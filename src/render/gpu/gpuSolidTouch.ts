// How much of a shaped cell a shadow ray must pass through to be stopped by it (gpuSolid.ts, checked by roofShadeSmoke)
/**
 * Metres. Sloped cells of a roof meet edge to edge, where they are no thickness at all: a sliver must stop the light there,
 * or every course lets a line of it through. Only within `near` of its start may a ray pass `hair` of matter (its own surface).
 */
export const SHAPE_TOUCH = { near: 0.15, hair: 0.03, far: -1e-3 };
