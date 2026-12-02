import SHARED_NICHES from '../../shared/niches.json'

// The tabs across the top of the home page, in order: "All", then every
// niche. The niches live in shared/niches.json, which the engine reads too.
// They must exactly match the niche rule in the database (migration 0004).
export const NICHES = ['All', ...SHARED_NICHES]
