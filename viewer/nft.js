// From the traits of an NFT to the models we have.
export const KIND = { Head: 'head', Face: 'face', Eyes: 'eyes', Neck: 'neck', Ring: 'ring', Chest: 'chest', Waist: 'waist', Hand: 'hands', Foot: 'feet', Weapon: 'weapon', 'Left Hand': 'left' };
const SPELLING = { vuples: 'vulpes', marshmellow: 'marshmallow', 'o..o': '0..0' }; // the list spells these in another way than the artwork
// '"Grim Shout" Grave Wand of Skill +1' looks like any other Grave Wand
export const plain = (s) => { const n = s.replace(/^".*?"\s*/, '').replace(/\s*\+1$/, '').replace(/\s+of (the )?[A-Z].*$/, '').trim(); return SPELLING[n.toLowerCase()] || n; };
// {look, traits: [{trait, value, missing}]}, or null if there is no such number. empty: the list has the number but no traits
export function find(data, id, list) {
  const row = data.nfts[id]; if (!row) return null; const look = {};
  const traits = data.traits.map((trait, i) => {
    const value = row[i], k = KIND[trait]; if (!k) return { trait, value }; const n = plain(value).toLowerCase(), o = list[k].find((q) => q.id !== 'none' && (q.trait || q.name).toLowerCase() === n);
    look[k] = o ? o.id : 'none'; return { trait, value, missing: !o && n !== 'none' && n !== '' };
  });
  return { look, traits, empty: !row.some((v, i) => KIND[data.traits[i]] && v) };
}
