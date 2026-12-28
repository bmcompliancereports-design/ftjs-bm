import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOTAL_VIDEO_DURATION_SEC,
  VIDEO_CHAPTERS,
  VIDEO_GUIDE_AUDIO_SRC,
  formatVideoTime,
  getActiveSubtitleChunk,
  getChapterForTime,
  getSceneProgress,
} from './videoGuideTimeline';

test('video chapters cover continuous 0:00 to 3:10 timeline synced with uploaded voice MP3', () => {
  assert.equal(
    VIDEO_GUIDE_AUDIO_SRC,
    '/assets/aistudio/ElevenLabs_audio_elevenlabs-v4_Hi__Andrea__Wel_2026-12-28T12_49_58_33ef4926.mp3'
  );
  assert.equal(VIDEO_CHAPTERS.length, 6);
  assert.equal(VIDEO_CHAPTERS[0].startSec, 0);
  assert.equal(VIDEO_CHAPTERS[VIDEO_CHAPTERS.length - 1].endSec, TOTAL_VIDEO_DURATION_SEC);
  assert.equal(formatVideoTime(TOTAL_VIDEO_DURATION_SEC), '3:10');
  assert.equal(VIDEO_CHAPTERS[0].narration.startsWith('Hi Andrea!'), true);

  for (let i = 1; i < VIDEO_CHAPTERS.length; i++) {
    assert.equal(VIDEO_CHAPTERS[i].startSec, VIDEO_CHAPTERS[i - 1].endSec);
  }

  for (const ch of VIDEO_CHAPTERS) {
    assert.ok(ch.subtitleCues.length >= 2, `Expected cues in ${ch.id}`);
    assert.equal(ch.subtitleCues[0].startSec, ch.startSec);
    assert.equal(ch.subtitleCues[ch.subtitleCues.length - 1].endSec, ch.endSec);
    for (let j = 1; j < ch.subtitleCues.length; j++) {
      assert.equal(ch.subtitleCues[j].startSec, ch.subtitleCues[j - 1].endSec);
    }
  }
});

test('narration and subtitle cues contain zero forbidden technical or AI terms', () => {
  const forbidden = /\b(AI|Gemini|OCR|model|IndexedDB|1600px|3-worker)\b/i;
  for (const ch of VIDEO_CHAPTERS) {
    assert.equal(forbidden.test(ch.narration), false, `Found forbidden term in ${ch.id}`);
    assert.equal(forbidden.test(ch.title), false, `Found forbidden term in title ${ch.id}`);
    assert.equal(forbidden.test(ch.chapterLabel), false, `Found forbidden term in label ${ch.id}`);
    for (const cue of ch.subtitleCues) {
      assert.equal(forbidden.test(cue.text), false, `Found forbidden term in subtitle of ${ch.id}`);
    }
  }
});

test('formatVideoTime formats seconds as M:SS cleanly', () => {
  assert.equal(formatVideoTime(0), '0:00');
  assert.equal(formatVideoTime(9.8), '0:09');
  assert.equal(formatVideoTime(22), '0:22');
  assert.equal(formatVideoTime(77), '1:17');
  assert.equal(formatVideoTime(190.51), '3:10');
  assert.equal(formatVideoTime(999), '3:10');
  assert.equal(formatVideoTime(-5), '0:00');
});

test('getChapterForTime maps exact ElevenLabs chapter boundaries to the right scene', () => {
  assert.equal(getChapterForTime(0).id, 'intro');
  assert.equal(getChapterForTime(21.9).id, 'intro');
  assert.equal(getChapterForTime(22).id, 'upload-forms');
  assert.equal(getChapterForTime(77).id, 'dashboard');
  assert.equal(getChapterForTime(109).id, 'monthly-report');
  assert.equal(getChapterForTime(140).id, 'consolidated');
  assert.equal(getChapterForTime(159).id, 'drive-settings');
  assert.equal(getChapterForTime(190.51).id, 'drive-settings');
});

test('getSceneProgress and getActiveSubtitleChunk match exact spoken timestamps', () => {
  const ch1 = VIDEO_CHAPTERS[0];
  assert.equal(
    getActiveSubtitleChunk(1.2, ch1),
    'Hi Andrea! Welcome sa bagong FTJS Portal ng Barangay Batong Malake!'
  );
  assert.equal(getActiveSubtitleChunk(20, ch1), 'Tara, ikutin natin!');

  const ch2 = VIDEO_CHAPTERS[1]; // Upload Forms: 22s - 77s
  assert.equal(getSceneProgress(22, ch2), 0);
  assert.equal(getSceneProgress(77, ch2), 1);
  assert.equal(
    getActiveSubtitleChunk(23, ch2),
    'Unahin natin ang Upload Forms. Dito ka magsisimula kada buwan.'
  );
  assert.equal(
    getActiveSubtitleChunk(63, ch2),
    'Kung may iba ka pang dokumentong gustong ipabasa, nandiyan din ang Upload Files.'
  );
  assert.equal(
    getActiveSubtitleChunk(70, ch2),
    'At kung kailangan mo ng quick reference tungkol sa Republic Act 11261, makikita mo sa itaas ang RA 11261 Guide.'
  );

  const ch6 = VIDEO_CHAPTERS[5]; // Drive & Settings: 159s - 190.51s
  assert.equal(
    getActiveSubtitleChunk(186, ch6),
    'Ready ka na, Andrea? Pindutin mo lang ang Upload Forms, piliin ang buwan, at simulan na natin!'
  );
});
