// Animation features for LazyMotion in Providers: loaded async after hydration, so no route's first-load JS
// carries them. domMax because SiteNav, Leaderboard and the live grids use layout animations.
export { domMax as default } from 'framer-motion';
