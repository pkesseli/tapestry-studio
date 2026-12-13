import type { ProjectData } from '@tapestry/core';
import { chosenFile, clipsOf } from './footage';

/** One shot of the film: its picture and sound, as project-relative paths. */
export interface FilmShot {
  shotId: string;
  /** The shot's video; missing shots are shown as black for their planned length. */
  video?: string;
  /** The spoken line, for shots that are a line; it replaces the video's own sound. */
  speech?: string;
  /** Planned length, used when there is no video. */
  seconds: number;
  /** True when the shot is a spoken line (its video's own sound is left out even before the reading exists). */
  line: boolean;
}

/** One scene of the film. */
export interface FilmScene {
  sceneId: string;
  heading: string;
  /** Music laid under the whole scene. */
  music?: string;
  shots: FilmShot[];
}

/** Everything needed to put the film together, in script order. */
export interface FilmPlan {
  title: string;
  scenes: FilmScene[];
  /** Shots that have no video yet. */
  missingVideo: number;
  /** Spoken lines that have not been read aloud yet. */
  missingSpeech: number;
  /** Scenes with a music note but no music yet. */
  missingMusic: number;
}

/**
 * Plans the film from what has been made: for each shot the accepted take (a final before a draft, else the newest
 * one ready), its spoken line, and each scene's music. Pure; the app's media layer turns the plan into a video file.
 * Nothing is left out silently: what is missing is counted so the interface can say so before exporting.
 * @param data The project.
 */
export function planFilm(data: ProjectData): FilmPlan {
  const videos = new Map(clipsOf(data).map((clip) => [clip.shotId, clip.path]));
  const plan: FilmPlan = {
    title: data.project.name,
    scenes: [],
    missingVideo: 0,
    missingSpeech: 0,
    missingMusic: 0,
  };
  for (const scene of data.scenes) {
    const music = chosenFile(data, scene.id, 'music');
    if (scene.music && !music) plan.missingMusic++;
    const shots = scene.shots.map((shot): FilmShot => {
      const video = videos.get(shot.id);
      const line = shot.dialogue.length > 0;
      const speech = line ? chosenFile(data, shot.id, 'speech') : undefined;
      if (!video) plan.missingVideo++;
      if (line && !speech) plan.missingSpeech++;
      return {
        shotId: shot.id,
        ...(video && { video }),
        ...(speech && { speech }),
        seconds: shot.durationSeconds,
        line,
      };
    });
    plan.scenes.push({
      sceneId: scene.id,
      heading: scene.heading,
      ...(music && { music }),
      shots,
    });
  }
  return plan;
}
