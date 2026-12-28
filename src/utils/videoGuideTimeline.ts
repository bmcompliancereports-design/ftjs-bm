export interface SubtitleCue {
  startSec: number;
  endSec: number;
  text: string;
}

export interface VideoChapter {
  id: string;
  index: number;
  chapterLabel: string;
  title: string;
  startSec: number;
  endSec: number;
  narration: string;
  subtitleCues: SubtitleCue[];
}

export const VIDEO_GUIDE_AUDIO_SRC =
  '/assets/aistudio/ElevenLabs_audio_elevenlabs-v4_Hi__Andrea__Wel_2026-12-28T12_49_58_33ef4926.mp3';

export const TOTAL_VIDEO_DURATION_SEC = 190.51; // 3:10 exact narration length

export const VIDEO_CHAPTERS: VideoChapter[] = [
  {
    id: 'intro',
    index: 0,
    chapterLabel: '1. Simula',
    title: 'HI ANDREA!',
    startSec: 0,
    endSec: 22,
    narration:
      'Hi Andrea! Welcome sa bagong FTJS Portal ng Barangay Batong Malake! Ginawa natin ito para mas mapadali ang monthly report mo para sa First Time Jobseekers Act. Imbes na isa-isang mag-type ng impormasyon at mano-manong magbilang, halos lahat ng kailangan mo nandito na sa iisang portal. Tara, ikutin natin!',
    subtitleCues: [
      {
        startSec: 0,
        endSec: 5,
        text: 'Hi Andrea! Welcome sa bagong FTJS Portal ng Barangay Batong Malake!',
      },
      {
        startSec: 5,
        endSec: 11,
        text: 'Ginawa natin ito para mas mapadali ang monthly report mo para sa First Time Jobseekers Act.',
      },
      {
        startSec: 11,
        endSec: 19,
        text: 'Imbes na isa-isang mag-type ng impormasyon at mano-manong magbilang, halos lahat ng kailangan mo nandito na sa iisang portal.',
      },
      {
        startSec: 19,
        endSec: 22,
        text: 'Tara, ikutin natin!',
      },
    ],
  },
  {
    id: 'upload-forms',
    index: 1,
    chapterLabel: '2. Upload Forms',
    title: 'UPLOAD FORMS',
    startSec: 22,
    endSec: 77,
    narration:
      'Unahin natin ang Upload Forms. Dito ka magsisimula kada buwan. Piliin mo lang muna ang tamang buwan, picturan ang Info Data Sheets ng mga aplikante, at i-upload ang mga litrato. Pwede kang mag-upload ng sampu, dalawampu, o kahit higit sa limampung larawan nang sabay-sabay. Ang system na ang magbabasa ng apelyido, pangalan kahit may letrang Ñ, birthday, edad, kasarian, educational attainment, kurso, at kung out-of-school youth ang aplikante. Diretso na ang mga detalye sa napili mong buwan, kaya ang kailangan mo na lang ay i-review kung tama ang pagkakabasa. Kung may iba ka pang dokumentong gustong ipabasa, nandiyan din ang Upload Files. At kung kailangan mo ng quick reference tungkol sa Republic Act 11261, makikita mo sa itaas ang RA 11261 Guide.',
    subtitleCues: [
      {
        startSec: 22,
        endSec: 26,
        text: 'Unahin natin ang Upload Forms. Dito ka magsisimula kada buwan.',
      },
      {
        startSec: 26,
        endSec: 34,
        text: 'Piliin mo lang muna ang tamang buwan, picturan ang Info Data Sheets ng mga aplikante, at i-upload ang mga litrato.',
      },
      {
        startSec: 34,
        endSec: 40,
        text: 'Pwede kang mag-upload ng sampu, dalawampu, o kahit higit sa limampung larawan nang sabay-sabay.',
      },
      {
        startSec: 40,
        endSec: 54,
        text: 'Ang system na ang magbabasa ng apelyido, pangalan kahit may letrang Ñ, birthday, edad, kasarian, educational attainment, kurso, at kung out-of-school youth ang aplikante.',
      },
      {
        startSec: 54,
        endSec: 61,
        text: 'Diretso na ang mga detalye sa napili mong buwan, kaya ang kailangan mo na lang ay i-review kung tama ang pagkakabasa.',
      },
      {
        startSec: 61,
        endSec: 66,
        text: 'Kung may iba ka pang dokumentong gustong ipabasa, nandiyan din ang Upload Files.',
      },
      {
        startSec: 66,
        endSec: 77,
        text: 'At kung kailangan mo ng quick reference tungkol sa Republic Act 11261, makikita mo sa itaas ang RA 11261 Guide.',
      },
    ],
  },
  {
    id: 'dashboard',
    index: 2,
    chapterLabel: '3. FTJS Dashboard',
    title: 'FTJS DASHBOARD',
    startSec: 77,
    endSec: 109,
    narration:
      'Next, punta naman tayo sa FTJS Dashboard. Dito mo makikita ang mga taga-Batong Malake na nag-avail ngayong buwan. Sa charts pa lang, kita mo na agad kung ilan ang lalaki, babae, college, high school, at out-of-school youth. May search bar din kung may partikular kang aplikanteng hinahanap. Sa listahan sa ibaba, pwede mong markahan bilang checked ang mga na-review mo na, buksan ang original na larawan kung may gustong i-double-check, o tanggalin ang duplicate entry kung meron.',
    subtitleCues: [
      {
        startSec: 77,
        endSec: 85,
        text: 'Next, punta naman tayo sa FTJS Dashboard. Dito mo makikita ang mga taga-Batong Malake na nag-avail ngayong buwan.',
      },
      {
        startSec: 85,
        endSec: 93,
        text: 'Sa charts pa lang, kita mo na agad kung ilan ang lalaki, babae, college, high school, at out-of-school youth.',
      },
      {
        startSec: 93,
        endSec: 97,
        text: 'May search bar din kung may partikular kang aplikanteng hinahanap.',
      },
      {
        startSec: 97,
        endSec: 109,
        text: 'Sa listahan sa ibaba, pwede mong markahan bilang checked ang mga na-review mo na, buksan ang original na larawan kung may gustong i-double-check, o tanggalin ang duplicate entry kung meron.',
      },
    ],
  },
  {
    id: 'monthly-report',
    index: 3,
    chapterLabel: '4. Monthly Report',
    title: 'MONTHLY REPORT',
    startSec: 109,
    endSec: 140,
    narration:
      'Ngayon, sa Monthly Report. Ito ang isa sa pinakapraktikal na bahagi ng portal. Hindi mo na kailangang mag-layout pa sa Word. Nakaayos na ang Monthly Report para sa DILG at DICT, sa long bond paper, kasama ang format, kulay, at mga pirma ng barangay. Hindi rin kasama sa report ang pribadong address at cellphone number ng mga aplikante. Kapag na-review mo na ang impormasyon, pwede mo nang i-print, i-save bilang PDF, o i-download bilang Word file.',
    subtitleCues: [
      {
        startSec: 109,
        endSec: 117,
        text: 'Ngayon, sa Monthly Report. Ito ang isa sa pinakapraktikal na bahagi ng portal. Hindi mo na kailangang mag-layout pa sa Word.',
      },
      {
        startSec: 117,
        endSec: 127,
        text: 'Nakaayos na ang Monthly Report para sa DILG at DICT, sa long bond paper, kasama ang format, kulay, at mga pirma ng barangay.',
      },
      {
        startSec: 127,
        endSec: 132,
        text: 'Hindi rin kasama sa report ang pribadong address at cellphone number ng mga aplikante.',
      },
      {
        startSec: 132,
        endSec: 140,
        text: 'Kapag na-review mo na ang impormasyon, pwede mo nang i-print, i-save bilang PDF, o i-download bilang Word file.',
      },
    ],
  },
  {
    id: 'consolidated',
    index: 4,
    chapterLabel: '5. Consolidated',
    title: 'CONSOLIDATED REPORT',
    startSec: 140,
    endSec: 159,
    narration:
      'Punta naman tayo sa Consolidated Report. Dito nakabuod ang records mula January hanggang December, pati na ang kabuuang bilang para sa buong taon. Automatic itong kumukuha ng totals mula sa mga monthly record na naka-save sa portal, kaya mas madaling panatilihing tugma ang iyong mga ulat.',
    subtitleCues: [
      {
        startSec: 140,
        endSec: 150,
        text: 'Punta naman tayo sa Consolidated Report. Dito nakabuod ang records mula January hanggang December, pati na ang kabuuang bilang para sa buong taon.',
      },
      {
        startSec: 150,
        endSec: 159,
        text: 'Automatic itong kumukuha ng totals mula sa mga monthly record na naka-save sa portal, kaya mas madaling panatilihing tugma ang iyong mga ulat.',
      },
    ],
  },
  {
    id: 'drive-settings',
    index: 5,
    chapterLabel: '6. Drive & Settings',
    title: 'DRIVE & SETTINGS',
    startSec: 159,
    endSec: TOTAL_VIDEO_DURATION_SEC,
    narration:
      "At para hindi mawala ang files ng barangay, may Google Drive backup din. Sa Barangay Settings, pwede mong i-upload ang official barangay seal at pirma ni Kapitan, i-update ang pangalan ng mga opisyal kung may pagbabago, at mag-download ng Excel copy o backup file kapag kailangan mo. Madali lang, 'di ba? Isang portal na para sa pag-upload, pag-review, at paggawa ng reports. Ready ka na, Andrea? Pindutin mo lang ang Upload Forms, piliin ang buwan, at simulan na natin!",
    subtitleCues: [
      {
        startSec: 159,
        endSec: 164,
        text: 'At para hindi mawala ang files ng barangay, may Google Drive backup din.',
      },
      {
        startSec: 164,
        endSec: 177,
        text: 'Sa Barangay Settings, pwede mong i-upload ang official barangay seal at pirma ni Kapitan, i-update ang pangalan ng mga opisyal kung may pagbabago, at mag-download ng Excel copy o backup file kapag kailangan mo.',
      },
      {
        startSec: 177,
        endSec: 184,
        text: "Madali lang, 'di ba? Isang portal na para sa pag-upload, pag-review, at paggawa ng reports.",
      },
      {
        startSec: 184,
        endSec: TOTAL_VIDEO_DURATION_SEC,
        text: 'Ready ka na, Andrea? Pindutin mo lang ang Upload Forms, piliin ang buwan, at simulan na natin!',
      },
    ],
  },
];

export function clampVideoTime(
  seconds: number,
  maxDuration: number = TOTAL_VIDEO_DURATION_SEC
): number {
  const limit = Number.isFinite(maxDuration) && maxDuration > 0 ? maxDuration : TOTAL_VIDEO_DURATION_SEC;
  if (!Number.isFinite(seconds) || seconds < 0) return 0;
  if (seconds > limit) return limit;
  return seconds;
}

export function formatVideoTime(
  seconds: number,
  maxDuration: number = TOTAL_VIDEO_DURATION_SEC
): string {
  const safe = Math.floor(clampVideoTime(seconds, maxDuration));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function getChapterForTime(
  seconds: number,
  maxDuration: number = TOTAL_VIDEO_DURATION_SEC
): VideoChapter {
  const safe = clampVideoTime(seconds, maxDuration);
  for (let i = VIDEO_CHAPTERS.length - 1; i >= 0; i--) {
    if (safe >= VIDEO_CHAPTERS[i].startSec) {
      return VIDEO_CHAPTERS[i];
    }
  }
  return VIDEO_CHAPTERS[0];
}

export function getSceneProgress(
  seconds: number,
  chapter: VideoChapter,
  maxDuration: number = TOTAL_VIDEO_DURATION_SEC
): number {
  const effectiveEnd =
    chapter.index === VIDEO_CHAPTERS.length - 1
      ? Math.max(chapter.endSec, maxDuration)
      : chapter.endSec;
  const duration = Math.max(0.001, effectiveEnd - chapter.startSec);
  const elapsed = clampVideoTime(seconds, Math.max(effectiveEnd, maxDuration)) - chapter.startSec;
  return Math.max(0, Math.min(1, elapsed / duration));
}

export function getActiveSubtitleChunk(seconds: number, chapter: VideoChapter): string {
  const cues = chapter.subtitleCues;
  if (cues.length === 0) return chapter.narration;
  if (cues.length === 1) return cues[0].text;

  if (seconds <= cues[0].startSec) {
    return cues[0].text;
  }

  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    if (seconds >= cue.startSec && seconds < cue.endSec) {
      return cue.text;
    }
  }

  return cues[cues.length - 1].text;
}
