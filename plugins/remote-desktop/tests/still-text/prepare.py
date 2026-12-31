"""Prepare a software-only test crate. Run with the plugin root and an empty directory.

From the plugin root, with an absolute writable STILL_OUT containing scene.bgra
(1920 x 1800, packed BGRA8, opaque, gray 128 in the rightmost 160 pixels):

    python3 tests/still-text/prepare.py . "$scratch"
    cd "$scratch"
    cargo test --offline --release --lib still_guard
    cargo test --offline --release --lib measure::still_text -- --exact --nocapture

Each run writes trace.jsonl (microsecond clock and AVCC hex), reference.i420
and native-size decoded I420 samples. Use a fresh STILL_OUT for STILL_MBPS=4.
Use the pinned protocol/ABR crates by path without the plugin build script,
audio, native platform module, capture worker or external connection.
"""

import json
import shutil
import sys
from pathlib import Path

root, out = (Path(arg).resolve() for arg in sys.argv[1:])
src = root / "src"
dest = out / "src"
if out == root or (out.exists() and any(out.iterdir())):
    sys.exit("Use a separate empty directory for the test crate")


def piece(text, start, stop):
    first = text.index(start)
    return text[first:text.index(stop, first)]


def write(name, text):
    path = dest / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


manifest = (root / "Cargo.toml").read_text()
package = piece(manifest, "[workspace.package]", 'build = "build.rs"')
deps = piece(manifest, "[dependencies]", "[target.")
deps = "\n".join(line for line in deps.splitlines() if not line.startswith("opusic-sys"))
deps = deps.replace('path = "crates/', f'path = "{(root / "crates").as_posix()}/')
out.mkdir(parents=True, exist_ok=True)
(out / "Cargo.toml").write_text(
    '[workspace]\nresolver = "2"\n' + package + 'build = false\nautobins = false\n'
    '[lib]\npath = "src/lib.rs"\n' + deps + '\n'
)
shutil.copyfile(root / "Cargo.lock", out / "Cargo.lock")
measure = json.dumps(str(root / "tests/still-text/measure.rs"), ensure_ascii=False)
write("lib.rs", f"""#![allow(unused)]
mod capture_feed;
mod cursor;
mod encoder;
mod platform;
mod screen_saver;
mod session;
mod uipi;
use session::rate_tests::{{StillJob, StillPipeline}};
#[path = {measure}]
mod measure;
""")
for name in ("cursor.rs", "encoder.rs", "screen_saver.rs", "uipi.rs",
             "platform/synthetic.rs", "session/display_updates.rs"):
    write(name, (src / name).read_text())

# Retain the synthetic display list and real target selection. No source starts.
platform = piece((src / "platform/mod.rs").read_text(), "use crate::cursor", "pub fn create_backend")
write("platform/mod.rs", "pub mod synthetic;\n" + platform.replace(
    '#[cfg(target_os = "macos")]', '#[cfg(any())]') + """
pub fn create_backend(synthetic: bool) -> Arc<dyn PlatformBackend> {
    assert!(synthetic);
    Arc::new(synthetic::SyntheticTestBackend::new())
}
""")
feed = (src / "capture_feed.rs").read_text()
write("capture_feed.rs", feed.replace(piece(feed, "    fn set_up(", "    fn on_started("),
                                     "    fn set_up(&mut self) {}\n"))
write("capture_feed/checked.rs", (src / "capture_feed/checked.rs").read_text())
write("capture_feed/checked/tests.rs", "")

# Exercise the actual queue, pacing, replay and output methods with a per-viewer
# clock and an immediate in-memory packet sink. Omit the manager and OS worker.
source = (src / "session.rs").read_text()
session = (source[:source.index("struct RunningViewer")] +
           piece(source, "enum EncoderWorkerCmd", "    fn spawn(") +
           piece(source, "    fn current_in_flight(", "#[allow(clippy::too_many_arguments)]\nasync fn run_viewer_loop"))
session = session.replace("bus: StreamBusHandle,", "clock: Instant, bus: Vec<bytes::Bytes>,")
write("session.rs", session.replace("Instant::now()", "self.clock") + "\npub(crate) mod rate_tests;\n")
capture = (src / "session/capture.rs").read_text()
write("session/capture.rs", capture[:capture.index("        let feed = &mut self.feed;")].replace(
    "Instant::now()", "self.clock") + "        self.bus.push(packet); Ok(())\n    }\n}\n")

rates = (src / "session/rate_tests.rs").read_text()
setup = piece(rates, "fn pipeline()", "async fn congested_pipeline()")
setup = setup.replace("let (client, _peer) = tokio::io::duplex(1024);", "")
setup = setup.replace("bus: StreamBusClient::from_async_stream(client).handle,",
                      "clock: Instant::now(), bus: Vec::new(),")
write("session/rate_tests.rs", "use super::*;\n" + setup +
      piece(rates, "fn picture(", "#[tokio::test]") +
      Path(__file__).with_name("cases.rs").read_text())
with (dest / "encoder.rs").open("a") as file:
    file.write("\npub(crate) fn accepted_fps(e: &OpenH264Encoder) -> u32 { e.fps }\n")
