export type BufferDurationSecs = 30 | 60;

export type RecordingResolution = '720p' | '1080p';

export type RecordingFps = 30 | 60;

export interface EncoderInfo {
  ffmpeg_available: boolean;
  ffmpeg_path: string | null;
  encoder_id: string;
  label: string;
  is_hardware: boolean;
  diagnostic_message: string | null;
}

export interface RecordingConfig {
  buffer_duration_secs: BufferDurationSecs;
  resolution: RecordingResolution;
  fps: RecordingFps;
  hotkey: string;
  capture_mic: boolean;
}

export interface RecordingStatus {
  is_recording: boolean;
  config: RecordingConfig;
  active_encoder: string | null;
  buffer_dir: string;
  clips_dir: string;
  last_error: string | null;
}

export interface LocalClip {
  id: string;
  file_path: string;
  file_name: string;
  file_size_bytes: number;
  duration_secs: number;
  detected_game: string;
  created_at: string;
}
