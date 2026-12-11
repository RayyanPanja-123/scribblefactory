// Hero kit `statue-field`: void-lattice's grey crowd under one warm light (a shortcut for { variant: "statue-field" }).
import { build as lattice } from "/page/hero/kits/void-lattice.js";
export const name = "statue-field";
export const build = (ctx, opts = {}) => lattice(ctx, { pose: "standing", at: [0, 0], ...opts, variant: "statue-field" });
