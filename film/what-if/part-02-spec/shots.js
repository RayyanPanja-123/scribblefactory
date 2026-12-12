// What if part 2, written as data: see shots.json and docs/film-format.md. The stub below is all a data film needs.
import { loadFilm } from '/lib/compose.js';
export const { shots, DURATION, warp } = await loadFilm(import.meta.url);
