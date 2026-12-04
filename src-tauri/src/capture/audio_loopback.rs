use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread::JoinHandle;

/// Handle that stops and joins the background WASAPI loopback audio streaming thread.
pub struct AudioLoopbackHandle {
    stop_flag: Arc<AtomicBool>,
    worker: Option<JoinHandle<()>>,
}

impl AudioLoopbackHandle {
    /// Signals the audio streaming thread to stop and waits for it to exit cleanly.
    pub fn stop(&mut self) {
        self.stop_flag.store(true, Ordering::Relaxed);
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}

impl Drop for AudioLoopbackHandle {
    fn drop(&mut self) {
        self.stop();
    }
}

/// Starts a WASAPI loopback (and optional mic) localhost TCP PCM `f32le` stream on Windows.
pub fn start_wasapi_audio_stream(capture_mic: bool) -> Option<(u16, AudioLoopbackHandle)> {
    #[cfg(windows)]
    {
        windows_impl::start_stream(capture_mic)
    }

    #[cfg(not(windows))]
    {
        let _ = capture_mic;
        None
    }
}

#[cfg(windows)]
mod windows_impl {
    use std::collections::VecDeque;
    use std::io::Write;
    use std::net::TcpListener;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex};
    use std::thread;
    use std::time::Duration;

    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    use cpal::{Device, SampleFormat, Stream, StreamConfig};

    use super::AudioLoopbackHandle;

    const TARGET_SAMPLE_RATE: u32 = 48_000;
    const TARGET_CHANNELS: usize = 2;
    const MAX_QUEUE_SAMPLES: usize = TARGET_SAMPLE_RATE as usize * TARGET_CHANNELS;
    const CHUNK_FRAMES: usize = 960; // 20ms at 48 kHz

    type SampleQueue = Arc<Mutex<VecDeque<f32>>>;

    fn push_resampled_stereo(
        queue: &SampleQueue,
        input: &[f32],
        src_rate: u32,
        src_channels: usize,
    ) {
        if src_channels == 0 || input.is_empty() {
            return;
        }
        let src_frames = input.len() / src_channels;
        if src_frames == 0 {
            return;
        }

        let dst_frames = if src_rate == TARGET_SAMPLE_RATE {
            src_frames
        } else {
            ((src_frames as u64 * TARGET_SAMPLE_RATE as u64) / src_rate.max(1) as u64).max(1)
                as usize
        };

        let Ok(mut guard) = queue.lock() else {
            return;
        };

        for idx in 0..dst_frames {
            let src_idx = if src_rate == TARGET_SAMPLE_RATE {
                idx
            } else {
                (idx * src_frames) / dst_frames
            }
            .min(src_frames - 1);

            let base = src_idx * src_channels;
            let left = input[base];
            let right = if src_channels >= 2 {
                input[base + 1]
            } else {
                left
            };

            if guard.len() + TARGET_CHANNELS > MAX_QUEUE_SAMPLES {
                let overflow = (guard.len() + TARGET_CHANNELS) - MAX_QUEUE_SAMPLES;
                let drain_len = overflow.min(guard.len());
                guard.drain(..drain_len);
            }
            guard.push_back(left);
            guard.push_back(right);
        }
    }

    fn spawn_device_capture_stream(
        device: &Device,
        config: StreamConfig,
        format: SampleFormat,
        queue: SampleQueue,
    ) -> Option<Stream> {
        let src_rate = config.sample_rate;
        let src_channels = config.channels as usize;

        let stream_res = match format {
            SampleFormat::F32 => device.build_input_stream(
                config,
                move |data: &[f32], _| {
                    push_resampled_stereo(&queue, data, src_rate, src_channels);
                },
                |_| {},
                None,
            ),
            SampleFormat::I16 => device.build_input_stream(
                config,
                move |data: &[i16], _| {
                    let floats: Vec<f32> = data.iter().map(|s| *s as f32 / 32768.0).collect();
                    push_resampled_stereo(&queue, &floats, src_rate, src_channels);
                },
                |_| {},
                None,
            ),
            _ => return None,
        };

        let stream = stream_res.ok()?;
        stream.play().ok()?;
        Some(stream)
    }

    fn drain_chunk(queue: &SampleQueue, out: &mut [f32]) {
        out.fill(0.0);
        let Ok(mut guard) = queue.lock() else {
            return;
        };
        let available = guard.len().min(out.len());
        for (dst, src) in out.iter_mut().zip(guard.drain(..available)) {
            *dst = src;
        }
    }

    pub fn start_stream(capture_mic: bool) -> Option<(u16, AudioLoopbackHandle)> {
        let host = cpal::default_host();
        let output_device = host.default_output_device()?;
        let output_cfg = output_device.default_output_config().ok()?;

        let mic_setup = if capture_mic {
            host.default_input_device().and_then(|dev| {
                let cfg = dev.default_input_config().ok()?;
                Some((dev, cfg.config(), cfg.sample_format()))
            })
        } else {
            None
        };

        let listener = TcpListener::bind("127.0.0.1:0").ok()?;
        let port = listener.local_addr().ok()?.port();
        let _ = listener.set_nonblocking(true);

        let stop_flag = Arc::new(AtomicBool::new(false));
        let stop_clone = Arc::clone(&stop_flag);
        let loop_cfg = output_cfg.config();
        let loop_fmt = output_cfg.sample_format();

        let worker = thread::spawn(move || {
            let loopback_queue: SampleQueue =
                Arc::new(Mutex::new(VecDeque::with_capacity(MAX_QUEUE_SAMPLES)));
            let mic_queue: SampleQueue =
                Arc::new(Mutex::new(VecDeque::with_capacity(MAX_QUEUE_SAMPLES)));

            let _loop_stream = spawn_device_capture_stream(
                &output_device,
                loop_cfg,
                loop_fmt,
                Arc::clone(&loopback_queue),
            );
            let _mic_stream = mic_setup.and_then(|(dev, cfg, fmt)| {
                spawn_device_capture_stream(&dev, cfg, fmt, Arc::clone(&mic_queue))
            });

            let mut client_stream = None;
            while !stop_clone.load(Ordering::Relaxed) {
                match listener.accept() {
                    Ok((stream, _)) => {
                        let _ = stream.set_nonblocking(false);
                        client_stream = Some(stream);
                        break;
                    }
                    Err(err) if err.kind() == std::io::ErrorKind::WouldBlock => {
                        thread::sleep(Duration::from_millis(25));
                    }
                    Err(_) => return,
                }
            }

            let Some(mut socket) = client_stream else {
                return;
            };

            let chunk_samples = CHUNK_FRAMES * TARGET_CHANNELS;
            let mut loop_buf = vec![0.0_f32; chunk_samples];
            let mut mic_buf = vec![0.0_f32; chunk_samples];
            let mut byte_buf = vec![0_u8; chunk_samples * 4];

            while !stop_clone.load(Ordering::Relaxed) {
                thread::sleep(Duration::from_millis(20));
                drain_chunk(&loopback_queue, &mut loop_buf);
                drain_chunk(&mic_queue, &mut mic_buf);

                for (idx, (l, m)) in loop_buf.iter().zip(mic_buf.iter()).enumerate() {
                    let mixed = (*l + *m).clamp(-1.0, 1.0);
                    let bytes = mixed.to_le_bytes();
                    let offset = idx * 4;
                    byte_buf[offset..offset + 4].copy_from_slice(&bytes);
                }

                if socket.write_all(&byte_buf).is_err() {
                    break;
                }
            }
        });

        Some((
            port,
            AudioLoopbackHandle {
                stop_flag,
                worker: Some(worker),
            },
        ))
    }
}
