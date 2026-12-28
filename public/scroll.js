// Smooth scrolling (https://github.com/darkroomengineering/lenis), kept in step with GSAP.
if (window.Lenis) {
  const synced = Boolean(window.gsap && window.ScrollTrigger);
  const lenis = new window.Lenis({ autoRaf: !synced, anchors: true, allowNestedScroll: true, respectReducedMotion: true });
  if (synced) {
    lenis.on('scroll', window.ScrollTrigger.update);
    window.gsap.ticker.add((time) => lenis.raf(time * 1000));
    window.gsap.ticker.lagSmoothing(0);
  }
}
