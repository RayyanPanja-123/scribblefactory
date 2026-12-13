// This film is data: see shots.json and docs/film-format.md. Written by the pipeline; nothing to edit here.
import { loadFilm } from '/lib/compose.js';
export const { shots, DURATION, warp } = await loadFilm(import.meta.url);
