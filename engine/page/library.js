// The library's custom items, one registry for every kind: what the user made in the dashboard (library/<kind>.json),
// handed to the page once (main.js setup, or a dashboard preview) and looked up by id while drawing. Built-ins stay
// in their own modules (stickman.js props, world.js sets, creatures.js bodies, actions.js moves); each module asks
// here for anything it doesn't build in. A new kind of item is a new key here and one lookup where it is drawn.
// Unknown ids throw: a typo never silently renders as something else.
export const KINDS = ["props", "sets", "objects", "creatures", "actions", "wardrobe", "worlds"];
const lib = Object.fromEntries(KINDS.map((k) => [k, new Map()]));

/** replace the custom items of each kind given ({ props: [...], sets: [...] }); kinds left out keep theirs */
export function setLibrary(data = {}) {
  for (const k of KINDS) if (data[k]) lib[k] = new Map(data[k].map((x) => [x.id, x]));
}

let imageUrl = (id, src) => `/lib/objects/${id}/${src}`; // render.mjs serves library/images/ at /lib/
/** where the pictures of image shapes are fetched from (the dashboard's preview points it at the API) */
export const setImageUrl = (f) => { imageUrl = f; };

/** decode the picture of every image shape of the objects and hang it on the shape (s.img), so drawing stays synchronous;
 *  a picture that will not load throws: a job never renders a blank banner */
/** urls: { src: url } to use instead of the library's (a picked file not uploaded yet); lenient (the dashboard preview):
 *  a missing picture is left out (s.img null) instead of failing */
export const loadItemImages = (o, { urls = {}, lenient = false } = {}) => Promise.all([...(o.shapes || []), ...Object.values(o.views || {}).flatMap((v) => v.shapes || [])]
  .filter((s) => s.shape === "image").map((s) => new Promise((ok, no) => {
    const img = new Image(), url = urls[s.src] ?? imageUrl(o.id, s.src), set = (v) => Object.defineProperty(s, "img", { value: v, configurable: true }); // not enumerable: a saved item never carries it
    img.onload = () => { set(img); ok(); };
    img.onerror = () => { if (!lenient) return no(new Error(`image ${url} did not load`)); set(null); ok(); };
    img.src = url;
  })));
export const loadImages = () => Promise.all(all("objects").map(loadItemImages));

/** every custom item of this kind */
export const all = (kind) => [...lib[kind].values()];

/** the custom item of this kind, or undefined */
export const find = (kind, id) => lib[kind].get(id);

/** the custom item of this kind; throws for an unknown id (the caller checked its built-ins first) */
export function lookup(kind, id) {
  const v = lib[kind].get(id);
  if (v === undefined) throw new Error(`unknown ${kind.endsWith("s") ? kind.slice(0, -1) : kind} "${id}": not built in and not in library/${kind}.json`);
  return v;
}

/** the World Item an @item row draws in this shot: its object, or, for the item `@cam on <item> mount front | behind` rides,
 *  the object with that head-on view laid over it (shapes, seats, clip_y) and `view: "front" | "back"` set; the side drawing
 *  when the object has no view of that side */
export function itemDef(shot, it) {
  const def = lookup("objects", it.object), side = shot.camera?.on === it.id && shot.camera.mount === "front" ? "front" : shot.camera?.on === it.id && shot.camera.mount === "behind" ? "back" : null;
  const v = side && def.views?.[side];
  return v ? { ...def, ...v, clip_y: v.clip_y ?? def.clip_y, view: side } : def;
}
