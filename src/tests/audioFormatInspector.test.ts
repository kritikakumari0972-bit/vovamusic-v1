import { describe, it, expect } from 'vitest';
import {
  inspectAudioBufferHeaders,
  buildHonestStreamAudioSpecs,
} from '../services/audio/audioFormatInspector';

describe('audioFormatInspector', () => {
  it('detects verified WAV PCM container header accurately', () => {
    const buf = new Uint8Array(64);
    // RIFF....WAVEfmt ....data
    buf.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
    buf.set([0x57, 0x41, 0x56, 0x45], 8); // WAVE
    buf.set([0x66, 0x6d, 0x74, 0x20], 12); // 'fmt '
    buf[16] = 16; // fmt chunk size = 16
    buf[22] = 2; // 2 channels
    // sampleRate = 48000 (0x0000BB80 LE -> 80 BB 00 00)
    buf[24] = 0x80;
    buf[25] = 0xbb;
    // byteRate = 192000 (0x0002EE00 LE -> 00 EE 02 00)
    buf[28] = 0x00;
    buf[29] = 0xee;
    buf[30] = 0x02;
    // bitDepth = 16
    buf[34] = 16;
    buf.set([0x64, 0x61, 0x74, 0x61], 36); // 'data'
    // data size = 192000 bytes (1 second)
    buf[40] = 0x00;
    buf[41] = 0xee;
    buf[42] = 0x02;

    const specs = inspectAudioBufferHeaders(buf, 'master.wav', 'audio/wav', 192044);
    expect(specs.format).toBe('WAV');
    expect(specs.isLossless).toBe(true);
    expect(specs.isMeasuredFromHeader).toBe(true);
    expect(specs.sampleRateHz).toBe(48000);
    expect(specs.bitDepth).toBe(16);
    expect(specs.channels).toBe(2);
    expect(specs.bitrateKbps).toBe(1536);
  });

  it('detects MPEG Layer III (MP3) frame header after ID3 and marks it lossy', () => {
    const buf = new Uint8Array(32);
    // Valid MPEG-1 Layer III, 320 kbps (index 14 = 0xE0), 44100 Hz (index 0), Stereo
    buf[0] = 0xff;
    buf[1] = 0xfb; // sync + MPEG1 + Layer3
    buf[2] = 0xe0; // 320kbps + 44100Hz
    buf[3] = 0x00; // Stereo

    const specs = inspectAudioBufferHeaders(buf, 'song.mp3', 'audio/mpeg', 4000000);
    expect(specs.format).toBe('MP3');
    expect(specs.isLossless).toBe(false);
    expect(specs.isMeasuredFromHeader).toBe(true);
    expect(specs.bitrateKbps).toBe(320);
    expect(specs.sampleRateHz).toBe(44100);
    expect(specs.channels).toBe(2);
  });

  it('never falsely labels compressed streams as lossless', () => {
    const mp3Stream = buildHonestStreamAudioSpecs({
      formatHint: 'mp3',
      qualityLabel: '320kbps MP3',
      isMeasuredFromFile: false,
    });
    expect(mp3Stream.format).toBe('MP3');
    expect(mp3Stream.bitrateKbps).toBe(320);
    expect(mp3Stream.isLossless).toBe(false);

    // Even if someone passes formatHint flac without a verified container, never claim lossless
    const unverifiedFlac = buildHonestStreamAudioSpecs({
      formatHint: 'flac',
      isMeasuredFromFile: false,
    });
    expect(unverifiedFlac.isLossless).toBe(false);
  });
});
