use rd_protocol::{encode_control_message, HostControlMessage};
use serde_json::json;
use std::io::Write;
use std::process::{Command, Stdio};

#[test]
fn binary_advertises_video_rate_on_protocol_four() {
    let mut child = Command::new(env!("CARGO_BIN_EXE_yuyu-remote-desktop"))
        .arg("--synthetic-test-source")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut input = child.stdin.take().unwrap();
    writeln!(
        input,
        "{}",
        json!({
            "type":"kettu.handshake", "protocolVersion":4, "pluginId":rd_protocol::PLUGIN_ID
        })
    )
    .unwrap();
    writeln!(input, "{}", json!({"type":"quit"})).unwrap();
    drop(input);
    let result = child.wait_with_output().unwrap();
    assert!(result.status.success());
    let ready: serde_json::Value = serde_json::from_slice(&result.stdout).unwrap();
    assert_eq!(ready["type"], "rd.ready");
    assert_eq!(ready["protocolVersion"], 4);
    let capabilities = ready["capabilities"].as_array().unwrap();
    for name in [
        "input.releaseAll",
        "control.skipUnknown",
        "input.clicks",
        "cursor.image",
        "video.rate",
    ] {
        assert!(capabilities.contains(&json!(name)), "missing {name}");
    }
}

#[test]
fn rate_messages_round_trip_without_changing_the_wire_keys() {
    for wire in [
        json!({"type":"video.rate", "bitrateBps":3200000, "fps":30}),
        json!({"type":"video.rate", "bitrateBps":1000000, "fps":0}),
        json!({"type":"video.rate"}),
    ] {
        let msg: HostControlMessage = serde_json::from_value(wire.clone()).unwrap();
        let bytes = encode_control_message(&msg).unwrap();
        assert_eq!(
            serde_json::from_slice::<serde_json::Value>(&bytes[4..]).unwrap(),
            wire
        );
    }
}
