import Foundation

extension IslandTestRunner {
  static func testChannelReads() {
    func allocatedBytes() -> Int {
      var stats = malloc_statistics_t()
      malloc_zone_statistics(nil, &stats)
      return stats.size_in_use
    }

    let pipe = Pipe()
    let queue = DispatchQueue(label: "island.test.channel")
    let received = DispatchSemaphore(value: 0)
    let ended = DispatchSemaphore(value: 0)
    var lines: [Data] = []
    let writer = pipe.fileHandleForWriting
    Channel(queue: queue).start(
      input: pipe.fileHandleForReading,
      onLine: { line in
        lines.append(line)
        received.signal()
      },
      onEnd: { ended.signal() }
    )

    // Wait for each line so a queue backlog cannot account for retained read buffers.
    let line = Data((String(repeating: "x", count: 256) + "\n").utf8)
    var baseline = 0
    for i in 0..<2112 {
      if i == 64 { baseline = allocatedBytes() }
      writer.write(line)
      guard received.wait(timeout: .now() + 5) == .success else {
        try? writer.close()
        expect(false, "channel stopped delivering lines")
        return
      }
    }
    let growth = allocatedBytes() - baseline
    expect(growth < 8 * 1024 * 1024, "channel retained \(growth) bytes while still open")

    writer.write(Data("one\ntw".utf8))
    writer.write(Data("o\n\n".utf8))
    writer.write(Data(repeating: 65, count: maxLineBytes + 1))
    writer.write(Data("\nthree\nunfinished".utf8))
    try? writer.close()
    guard ended.wait(timeout: .now() + 5) == .success else {
      expect(false, "channel did not report EOF")
      return
    }
    expect(lines.count == 2115, "empty, oversized and unfinished lines are skipped")
    expect(
      lines.suffix(3).map { String(decoding: $0, as: UTF8.self) } == ["one", "two", "three"],
      "complete lines arrive in order before EOF")
  }
}
