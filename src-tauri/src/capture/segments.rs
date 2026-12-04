use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

pub const SEGMENT_DURATION_SECS: u32 = 5;
const MIN_VALID_SEGMENT_BYTES: u64 = 1024;

/// Metadata for an individual circular MPEG-TS segment file on disk.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SegmentFile {
    pub path: PathBuf,
    pub modified_ms: u128,
    pub size_bytes: u64,
}

/// Computes `-segment_wrap` ring buffer capacity (`requested_segments + 2` headroom).
pub fn compute_segment_wrap(buffer_duration_secs: u32) -> u32 {
    buffer_duration_secs.div_ceil(SEGMENT_DURATION_SECS) + 2
}

/// Selects valid `.ts` segments in true chronological order covering `buffer_duration_secs`.
pub fn select_chronological_segments(
    segments: &[SegmentFile],
    buffer_duration_secs: u32,
) -> Vec<PathBuf> {
    let mut valid: Vec<&SegmentFile> = segments
        .iter()
        .filter(|seg| seg.size_bytes >= MIN_VALID_SEGMENT_BYTES)
        .collect();

    valid.sort_by(|a, b| {
        a.modified_ms
            .cmp(&b.modified_ms)
            .then_with(|| a.path.cmp(&b.path))
    });

    let max_segments = buffer_duration_secs.div_ceil(SEGMENT_DURATION_SECS) as usize;
    let start_idx = valid.len().saturating_sub(max_segments);

    valid[start_idx..]
        .iter()
        .map(|seg| seg.path.clone())
        .collect()
}

/// Formats an FFmpeg concat demuxer `list.txt` manifest from ordered segment paths.
pub fn build_concat_manifest(paths: &[PathBuf]) -> String {
    let mut out = String::new();
    for path in paths {
        let normalized = path
            .to_string_lossy()
            .replace('\\', "/")
            .replace('\'', "'\\''");
        out.push_str(&format!("file '{normalized}'\n"));
    }
    out
}

/// Scans `buffer_dir` for `seg_*.ts` files and reads their size and modification timestamps.
pub fn collect_buffer_segments(buffer_dir: &Path) -> Vec<SegmentFile> {
    let Ok(entries) = fs::read_dir(buffer_dir) else {
        return Vec::new();
    };

    let mut segments = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if !name.starts_with("seg_") || !name.ends_with(".ts") {
            continue;
        }
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        let modified_ms = metadata
            .modified()
            .ok()
            .and_then(|ts| ts.duration_since(UNIX_EPOCH).ok())
            .map(|dur| dur.as_millis())
            .unwrap_or(0);

        segments.push(SegmentFile {
            path,
            modified_ms,
            size_bytes: metadata.len(),
        });
    }

    segments
}

#[cfg(test)]
mod tests {
    use super::*;

    fn seg(name: &str, modified_ms: u128, size_bytes: u64) -> SegmentFile {
        SegmentFile {
            path: PathBuf::from(format!("C:/temp/clipai-buffer/{name}")),
            modified_ms,
            size_bytes,
        }
    }

    #[test]
    fn computes_wrap_capacity_with_headroom() {
        assert_eq!(compute_segment_wrap(30), 8);
        assert_eq!(compute_segment_wrap(60), 14);
    }

    #[test]
    fn orders_wrapped_ring_segments_chronologically_and_slices_requested_window() {
        // Simulates a wrapped 8-slot buffer where seg_000 and seg_001 are the newest wrapped slots.
        let segments = vec![
            seg("seg_000.ts", 8_000, 150_000),
            seg("seg_001.ts", 9_000, 150_000),
            seg("seg_002.ts", 2_000, 150_000),
            seg("seg_003.ts", 3_000, 150_000),
            seg("seg_004.ts", 4_000, 150_000),
            seg("seg_005.ts", 5_000, 150_000),
            seg("seg_006.ts", 6_000, 150_000),
            seg("seg_007.ts", 7_000, 150_000),
            seg("seg_008.ts", 10_000, 512), // Tiny/incomplete segment ignored
        ];

        let selected = select_chronological_segments(&segments, 30);
        let names: Vec<String> = selected
            .iter()
            .filter_map(|p| p.file_name().and_then(|n| n.to_str()).map(String::from))
            .collect();

        assert_eq!(
            names,
            vec![
                "seg_004.ts",
                "seg_005.ts",
                "seg_006.ts",
                "seg_007.ts",
                "seg_000.ts",
                "seg_001.ts",
            ]
        );
    }

    #[test]
    fn selects_all_valid_segments_when_buffer_is_smaller_than_window() {
        let segments = vec![
            seg("seg_000.ts", 1_000, 100_000),
            seg("seg_001.ts", 2_000, 100_000),
        ];

        let selected = select_chronological_segments(&segments, 60);
        assert_eq!(selected.len(), 2);
    }

    #[test]
    fn builds_ffmpeg_concat_manifest_with_forward_slashes() {
        let manifest = build_concat_manifest(&[
            PathBuf::from(r"C:\Temp\seg_000.ts"),
            PathBuf::from(r"C:\Temp\seg_001.ts"),
        ]);

        assert_eq!(
            manifest,
            "file 'C:/Temp/seg_000.ts'\nfile 'C:/Temp/seg_001.ts'\n"
        );
    }
}
