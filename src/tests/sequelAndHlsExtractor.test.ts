import { describe, it, expect } from 'vitest';
import {
  extractSequelMarker,
  hasUnrequestedSequelOrPartNumber,
  isVerifiedTrackRelevant,
  hasGroundedQueryRelationship,
} from '../services/ai/songDetectorGuardrails';
import { buildCoreCatalogLookupQuery } from '../services/ai/junkMusicFilter';
import {
  parseHlsMasterPlaylist,
  parseHlsMediaPlaylist,
  MpegTsAudioDemuxer,
} from '../utils/hlsAudioExtractor';

function buildTsPacket(pid: number, pusi: boolean, payload: Buffer): Buffer {
  const pkt = Buffer.alloc(188, 0xff);
  pkt[0] = 0x47;
  pkt[1] = (pusi ? 0x40 : 0x00) | ((pid >> 8) & 0x1f);
  pkt[2] = pid & 0xff;
  pkt[3] = 0x10; // payload only, continuity counter 0
  payload.copy(pkt, 4, 0, Math.min(payload.length, 184));
  return pkt;
}

describe('Sequel / Part Disambiguation & Pure-Node HLS Audio Extractor', () => {
  it('detects trailing sequel/part markers without false positives on leading numbers', () => {
    expect(extractSequelMarker('80 Lakh')).toBe('');
    expect(extractSequelMarker('80 Lakh (feat. Sweta Chauhan, Kala Dighal)')).toBe('');
    expect(extractSequelMarker('295')).toBe('');
    expect(extractSequelMarker('52 Bars')).toBe('');
    expect(extractSequelMarker('80 LAKH 2')).toBe('2');
    expect(extractSequelMarker('Aashiqui 2')).toBe('2');
    expect(extractSequelMarker('Kahani Suno 2.0')).toBe('2');
    expect(extractSequelMarker('80 Lakh Part 2')).toBe('2');
    expect(extractSequelMarker('Song Title III')).toBe('3');
  });

  it('rejects unrequested sequels (80 LAKH 2) when searching 80 Lakh (feat. Sweta Chauhan, Kala Dighal)', () => {
    const query = '80 Lakh (feat. Sweta Chauhan, Kala Dighal)';
    expect(buildCoreCatalogLookupQuery(query)).toBe('80 lakh');
    expect(hasUnrequestedSequelOrPartNumber('80 LAKH 2', query)).toBe(true);
    expect(hasUnrequestedSequelOrPartNumber('80 Lakh', query)).toBe(false);
    expect(hasUnrequestedSequelOrPartNumber('80 LAKH 2', '80 lakh 2')).toBe(false);

    const sequelGrounded = hasGroundedQueryRelationship({
      title: '80 LAKH 2',
      artist: 'D Naveen',
      rawQuery: query,
      cleanQuery: '80 lakh',
    });
    expect(sequelGrounded.directTitleHit).toBe(false);

    const originalGrounded = hasGroundedQueryRelationship({
      title: '80 Lakh',
      artist: 'D Naveen, Shiva Choudhary, Kala Dighal, Sweta Chauhan',
      rawQuery: query,
      cleanQuery: '80 lakh',
    });
    expect(originalGrounded.directTitleHit).toBe(true);

    const sequelRelevant = isVerifiedTrackRelevant({
      trackTitle: '80 LAKH 2',
      trackArtist: 'D Naveen',
      targetTitle: '80 Lakh',
      targetArtist: 'D Naveen',
      rawScore: 3000,
    });
    expect(sequelRelevant).toBe(false);

    const originalRelevant = isVerifiedTrackRelevant({
      trackTitle: '80 Lakh',
      trackArtist: 'D Naveen, Shiva Choudhary, Kala Dighal, Sweta Chauhan',
      targetTitle: '80 Lakh',
      targetArtist: 'D Naveen',
      rawScore: 3000,
    });
    expect(originalRelevant).toBe(true);
  });

  it('parses HLS master and media playlists prioritizing audio-only or lowest-bandwidth variant', () => {
    const master = `#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=2400000,CODECS="avc1.4d401f,mp4a.40.2"
high/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=450000,CODECS="avc1.42e00d,mp4a.40.2"
low/index.m3u8
`;
    const variants = parseHlsMasterPlaylist(master, 'https://cdn.example.com/hls/master.m3u8');
    expect(variants.length).toBe(2);
    expect(variants[0].url).toBe('https://cdn.example.com/hls/low/index.m3u8');
    expect(variants[0].bandwidth).toBe(450000);

    const media = `#EXTM3U
#EXT-X-TARGETDURATION:6
#EXTINF:6.0,
seg-001.ts
#EXTINF:6.0,
seg-002.ts
`;
    const parsedMedia = parseHlsMediaPlaylist(media, 'https://cdn.example.com/hls/low/index.m3u8');
    expect(parsedMedia.isTs).toBe(true);
    expect(parsedMedia.isEncrypted).toBe(false);
    expect(parsedMedia.segmentUrls).toEqual([
      'https://cdn.example.com/hls/low/seg-001.ts',
      'https://cdn.example.com/hls/low/seg-002.ts',
    ]);
  });

  it('demuxes MPEG-TS PAT/PMT + PES audio stream cleanly into raw ADTS AAC bytes', () => {
    // Minimal PAT pointing program 1 -> PMT PID 0x1000
    const patSection = Buffer.alloc(16, 0);
    patSection[0] = 0x00; // table_id
    patSection[1] = 0xb0;
    patSection[2] = 0x0d; // section_length = 13 (total 16 bytes)
    patSection[8] = 0x00;
    patSection[9] = 0x01; // prog_num = 1
    patSection[10] = 0xf0; // PID 0x1000
    patSection[11] = 0x00;
    const patPayload = Buffer.concat([Buffer.from([0x00]), patSection]);

    // Minimal PMT declaring AAC (stream_type 0x0f) on PID 0x0101
    const pmtSection = Buffer.alloc(21, 0);
    pmtSection[0] = 0x02; // table_id
    pmtSection[1] = 0xb0;
    pmtSection[2] = 0x12; // section_length = 18 (total 21 bytes)
    pmtSection[10] = 0xf0;
    pmtSection[11] = 0x00; // program_info_length = 0
    pmtSection[12] = 0x0f; // ADTS AAC stream type
    pmtSection[13] = 0xe1; // PID 0x0101
    pmtSection[14] = 0x01;
    pmtSection[15] = 0xf0;
    pmtSection[16] = 0x00; // es_info_length = 0
    const pmtPayload = Buffer.concat([Buffer.from([0x00]), pmtSection]);

    const adtsPayload = Buffer.from([0xff, 0xf1, 0x50, 0x80, 0x02, 0x1f, 0xfc, 0xde, 0x04, 0x00]);
    const pesHeader = Buffer.from([0x00, 0x00, 0x01, 0xc0, 0x00, 0x10, 0x80, 0x00, 0x00]);
    const audioPayload = Buffer.concat([pesHeader, adtsPayload]);

    const tsStream = Buffer.concat([
      buildTsPacket(0x0000, true, patPayload),
      buildTsPacket(0x1000, true, pmtPayload),
      buildTsPacket(0x0101, true, audioPayload),
    ]);

    const demuxer = new MpegTsAudioDemuxer();
    const chunkOut = demuxer.pushTsChunk(tsStream);
    const tailOut = demuxer.flush();
    const combined = Buffer.concat([chunkOut, tailOut]);

    expect(demuxer.audioCodec).toBe('aac');
    expect(combined.subarray(0, adtsPayload.length).equals(adtsPayload)).toBe(true);
  });
});
