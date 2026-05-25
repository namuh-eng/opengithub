use criterion::{criterion_group, criterion_main, BenchmarkId, Criterion, Throughput};
use serde_json::{json, Value};

fn synthetic_diff_payload(file_count: usize, line_count: usize) -> Value {
    let lines_per_file = (line_count / file_count.max(1)).max(1);
    let files = (0..file_count)
        .map(|file_index| {
            let lines = (0..lines_per_file)
                .map(|line_index| {
                    json!({
                        "kind": if line_index % 7 == 0 { "added" } else if line_index % 11 == 0 { "removed" } else { "context" },
                        "oldLine": if line_index % 7 == 0 { Value::Null } else { json!(line_index + 1) },
                        "newLine": if line_index % 11 == 0 { Value::Null } else { json!(line_index + 1) },
                        "content": format!("line {line_index:04} in file {file_index:04} -- synthetic diff payload for perf baselines"),
                        "position": line_index + 1,
                        "commentCount": if line_index % 97 == 0 { 1 } else { 0 },
                    })
                })
                .collect::<Vec<_>>();
            json!({
                "id": format!("file-{file_index}"),
                "path": format!("src/generated/file_{file_index:04}.rs"),
                "status": if file_index % 13 == 0 { "added" } else { "modified" },
                "additions": lines_per_file / 3,
                "deletions": lines_per_file / 5,
                "byteSize": lines_per_file * 96,
                "blobOid": format!("synthetic-{file_index:040}"),
                "language": "Rust",
                "hunks": [{
                    "id": format!("hunk-{file_index}"),
                    "header": format!("@@ -1,{lines_per_file} +1,{lines_per_file} @@"),
                    "oldStart": 1,
                    "oldLines": lines_per_file,
                    "newStart": 1,
                    "newLines": lines_per_file,
                    "lines": lines,
                }],
                "comments": [],
            })
        })
        .collect::<Vec<_>>();

    json!({
        "repository": { "ownerLogin": "perf", "name": "diff-baseline" },
        "diffSummary": { "totalFiles": file_count, "additions": line_count / 3, "deletions": line_count / 5 },
        "files": files,
    })
}

fn bench_diff_payload_serialization(c: &mut Criterion) {
    let mut group = c.benchmark_group("diff_payload_serialization");
    for (label, files, lines) in [
        ("pr_100_files_5000_lines", 100, 5_000),
        ("commit_500_files_50000_lines", 500, 50_000),
    ] {
        let payload = synthetic_diff_payload(files, lines);
        group.throughput(Throughput::Elements(lines as u64));
        group.bench_with_input(
            BenchmarkId::new("serde_json_to_vec", label),
            &payload,
            |b, payload| {
                b.iter(|| serde_json::to_vec(payload).expect("synthetic payload serializes"));
            },
        );
    }
    group.finish();
}

criterion_group!(benches, bench_diff_payload_serialization);
criterion_main!(benches);
