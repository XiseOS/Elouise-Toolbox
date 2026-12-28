// Where Elouise's command wheel (thralls/ui/radial-menu.js) and Nova (nova/foundry.mjs) meet, without either needing the other.
//   state(actorId)   Nova's side: how she is for this caster on the scene in view, and what can be asked of her. Null while she sleeps.
//   steers(actorId)  the wheel's side: does this user steer this caster by the wheel? Then Nova's own menu does not open under the pointer.
export const novaLink = { state: () => null, steers: () => false };
