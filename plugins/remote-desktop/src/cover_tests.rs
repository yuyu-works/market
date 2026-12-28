//! Exercise the same host loop as stdin, including its EOF path. Never talk to the OS.
use super::*;
use platform::synthetic::SyntheticTestBackend;
use std::sync::Arc;

async fn run(messages: &[&str], lock_delay: Duration) -> Vec<&'static str> {
    let backend = Arc::new(SyntheticTestBackend::new());
    *backend.lock_delay.lock().unwrap() = lock_delay;
    let (tx, rx) = tokio::sync::mpsc::channel(8);
    for message in messages {
        tx.send(serde_json::from_str(message).unwrap())
            .await
            .unwrap();
    }
    drop(tx);
    tokio::time::timeout(
        Duration::from_millis(500),
        run_host(backend.clone(), rx, Duration::from_millis(30)),
    )
    .await
    .expect("must not wait indefinitely for the lock");
    let calls = backend.cover_calls.lock().unwrap().clone();
    calls
}

const PROTECTED: &str = r#"{"type":"rd.cover","id":1,"on":true,"lockIfHostGone":true}"#;
const PREVIEW: &str = r#"{"type":"rd.cover","id":2,"on":true,"lockIfHostGone":false}"#;
const OFF: &str = r#"{"type":"rd.cover","id":3,"on":false}"#;
const QUIT: &str = r#"{"type":"quit"}"#;

#[tokio::test]
async fn eof_and_quit_lock_before_removing_the_cover() {
    for input in [&[PROTECTED][..], &[PROTECTED, QUIT][..]] {
        assert_eq!(
            run(input, Duration::ZERO).await,
            ["cover", "lock", "locked", "uncover"]
        );
    }
}

#[tokio::test]
async fn lock_timeout_still_releases_the_desktop() {
    assert_eq!(
        run(&[PROTECTED], Duration::from_millis(250)).await,
        ["cover", "lock", "uncover"]
    );
}

#[tokio::test]
async fn no_lock_after_preview_explicit_removal_or_no_request() {
    assert!(run(&[], Duration::ZERO).await.is_empty());
    assert_eq!(run(&[PREVIEW], Duration::ZERO).await, ["cover", "uncover"]);
    assert_eq!(
        run(&[PROTECTED, OFF], Duration::ZERO).await,
        ["cover", "uncover"]
    );
    assert_eq!(
        run(&[PROTECTED, PREVIEW], Duration::ZERO).await,
        ["cover", "cover", "uncover"]
    );
}
