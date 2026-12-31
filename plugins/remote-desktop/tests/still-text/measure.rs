//! Offline OpenH264 comparison. The fixture provides the viewer's real pacing,
//! timer and packet paths. Encode and decode durations use a separate wall clock.
use crate::encoder::{OpenH264Encoder, VideoEncoder};
use crate::StillPipeline;
use openh264::{decoder::Decoder, formats::YUVSource};
use rd_protocol::{avcc_to_annex_b, parse_avcc_config, VIDEO_HEADER_BYTES};
use serde_json::json;
use std::{collections::VecDeque, fs, io::Write, path::Path, time::Instant};

const W: usize = 1920;
const H: usize = 1080;
const STOP: u64 = 2_000_000;
const RESUME: u64 = 6_000_000;

fn pixels(scene: &[u8], timestamp: u64) -> &[u8] {
    let step = if timestamp < RESUME {
        (timestamp * 30 + 500_000) / 1_000_000
    } else {
        61 + ((timestamp - RESUME) * 30 + 500_000) / 1_000_000
    };
    &scene[step as usize * 8 * W * 4..][..W * H * 4]
}

fn hex(bytes: &[u8]) -> String {
    use std::fmt::Write;
    let mut s = String::with_capacity(bytes.len() * 2);
    for x in bytes {
        write!(s, "{x:02x}").unwrap();
    }
    s
}

fn decode(dec: &mut Decoder, config: &[u8], payload: &[u8]) -> (Vec<u8>, u128) {
    let mut au = Vec::new();
    if !config.is_empty() {
        let c = parse_avcc_config(config).unwrap();
        for nal in c.sps_list.into_iter().chain(c.pps_list) {
            au.extend_from_slice(&[0, 0, 0, 1]);
            au.extend(nal);
        }
    }
    au.extend(avcc_to_annex_b(payload).unwrap());
    let start = Instant::now();
    let yuv = dec.decode(&au).unwrap().expect("one frame per access unit");
    let elapsed = start.elapsed().as_micros();
    assert_eq!(yuv.dimensions(), (W, H));
    let (sy, su, sv) = yuv.strides();
    let mut out = Vec::with_capacity(W * H * 3 / 2);
    for (data, stride, scale) in [(yuv.y(), sy, 1), (yuv.u(), su, 2), (yuv.v(), sv, 2)] {
        for y in 0..H / scale {
            out.extend_from_slice(&data[y * stride..][..W / scale]);
        }
    }
    (out, elapsed)
}

// Compare to both the current and preceding source position on a pixel grid.
// The uniform strip to the right is independent of scroll position.
fn check(yuv: &[u8], src: &[u8], old: &[u8]) -> [f64; 5] {
    let mut sums = [0_u64; 5];
    let (mut black, mut flat_delta) = (0, 0);
    for i in (0..W * H).step_by(7) {
        let y = i32::from(yuv[i]);
        black += u64::from(y <= 20);
        if i % W >= 1776 {
            sums[3] += y as u64;
            sums[4] += 1;
            flat_delta = flat_delta.max((y - 126).abs());
        } else {
            for (j, frame) in [src, old].iter().enumerate() {
                let p = &frame[i * 4..];
                let v = 66 * i32::from(p[2]) + 129 * i32::from(p[1]) + 25 * i32::from(p[0]);
                sums[j] += (y - 16 - ((v + 128) >> 8)).unsigned_abs() as u64;
            }
            sums[2] += 1;
        }
    }
    let [now, prev, count, flat, n] = sums.map(|s| s as f64);
    [
        now / count,
        prev / count,
        flat / n,
        black as f64 / (count + n),
        f64::from(flat_delta),
    ]
}

async fn play(dir: &Path, log: &mut fs::File, scene: &[u8], mbps: u32, mode: &str, n: u32) {
    let run = format!("{mbps}m-{mode}-{n}");
    let bps = mbps * 1_000_000;
    let rate = (mode != "auto").then_some((bps, 30));
    let mut pipe = StillPipeline::new(W as u32, H as u32, rate);
    let mut fps = pipe.fps();
    let mut enc = OpenH264Encoder::new(W as u32, H as u32, fps, bps).unwrap();
    let mut dec = Decoder::new().unwrap();
    let mut input = (0..=60)
        .map(|i| i * 1_000_000 / 30)
        .chain((0..30).map(|i| RESUME + i * 1_000_000 / 30))
        .peekable();
    let mut acks: VecDeque<(u64, u32)> = VecDeque::new();
    let mut previous = 0;
    let mut resumed = false;
    let mut attempts = 0;
    let mut skips = 0;
    let mut refinement = None;
    for tick in 0..1000 {
        let arrival = input.peek().copied().unwrap_or(u64::MAX);
        let ack = acks.front().map_or(u64::MAX, |a| a.0);
        let now = arrival
            .min(ack)
            .min(pipe.next_deadline().unwrap_or(u64::MAX));
        if now >= 7_000_000 {
            break;
        }
        assert!(tick < 999, "clock failed to advance");
        pipe.at(now);
        if now == arrival {
            pipe.capture(input.next().unwrap());
        }
        if now == ack {
            pipe.ack(acks.pop_front().unwrap().1);
        }
        pipe.fire();
        while let Some(job) = pipe.take() {
            let ts = job.timestamp_us;
            let src = pixels(scene, ts);
            if job.refine {
                attempts += 1;
                assert_eq!(ts, previous);
                assert!(!job.options.force_keyframe);
                assert_eq!(job.options.quality_refine, rate.is_none());
            }
            // Apply the newest real rate on every normal job, including when
            // no rate change was attached to the first job after the pause.
            fps = job.fps.unwrap_or(fps);
            let hint = if job.refine && mode == "24" && fps == 30 {
                24
            } else {
                fps
            };
            enc.update_fps(hint);
            assert_eq!(crate::encoder::accepted_fps(&enc), hint);
            if rate.is_some() {
                assert_eq!(job.bitrate_bps, bps);
                assert!(!job.options.quality_refine);
            }
            enc.update_bitrate(job.bitrate_bps);
            let start = Instant::now();
            let result = enc
                .encode_bgra_with_options(src, W as u32, H as u32, W * 4, ts, job.options)
                .unwrap();
            let encode_us = start.elapsed().as_micros();
            let key = result.as_ref().is_some_and(|f| f.is_keyframe);
            let packets = pipe.finish(job, result).await;
            if mode == "skip" {
                pipe.skip_refine();
            }
            let Some(packet) = packets.last() else {
                skips += 1;
                continue;
            };
            let config = if packets.len() == 2 {
                &packets[0][VIDEO_HEADER_BYTES..]
            } else {
                &[]
            };
            let payload = &packet[VIDEO_HEADER_BYTES..];
            let seq = u32::from_be_bytes(packet[4..8].try_into().unwrap());
            assert!(ts >= previous);
            assert_eq!(ts, u64::from_be_bytes(packet[8..16].try_into().unwrap()));
            if rate.is_none() {
                acks.push_back((now + 40_000, seq));
            }
            let (decoded, decode_us) = decode(&mut dec, config, payload);
            let scan = check(&decoded, src, pixels(scene, previous));
            let kind = if job.refine {
                refinement = Some(payload.len());
                "refine"
            } else if ts >= RESUME {
                "resume"
            } else {
                "motion"
            };
            if job.refine || ts == STOP || (ts >= RESUME && !resumed) {
                fs::write(dir.join(format!("{run}-{kind}.i420")), &decoded).unwrap();
            }
            resumed |= ts >= RESUME;
            previous = ts;
            writeln!(log, "{}", json!({
                "run":run, "t_us":now, "ts_us":ts, "seq":seq, "kind":kind, "key":key,
                "config":hex(config), "payload":hex(payload), "hint":hint, "bps":job.bitrate_bps,
                "boost":job.options.quality_refine, "encode_us":encode_us, "decode_us":decode_us,
                "scan":scan,
            })).unwrap();
        }
    }
    assert!(attempts <= 1 && resumed);
    if mode == "skip" {
        assert_eq!(attempts, 0);
    }
    println!("{run} attempts={attempts} refine={refinement:?} skips={skips}");
}

#[tokio::test]
async fn still_text() {
    let dir = std::env::var_os("STILL_OUT").unwrap();
    let dir = Path::new(&dir);
    let scene = fs::read(dir.join("scene.bgra")).unwrap();
    assert_eq!(scene.len(), W * 1800 * 4);
    let mut reference = vec![0; W * H * 3 / 2];
    crate::encoder::bgra_to_i420(pixels(&scene, STOP), W, H, W * 4, &mut reference);
    fs::write(dir.join("reference.i420"), reference).unwrap();
    let mut log = fs::File::create(dir.join("trace.jsonl")).unwrap();
    let mbps = std::env::var("STILL_MBPS").map_or(1, |s| s.parse().unwrap());
    assert!(matches!(mbps, 1 | 4));
    for n in 0..10 {
        for mode in ["base", "24", "skip", "auto"] {
            play(dir, &mut log, &scene, mbps, mode, n).await;
        }
    }
}
