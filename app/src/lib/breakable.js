/** Lets a long name like "Push/Pull/Legs/Upper/Lower" wrap after a slash instead of running off its card. */
export const breakable = (name) => String(name ?? '').replace(/\//g, '/\u200b');
