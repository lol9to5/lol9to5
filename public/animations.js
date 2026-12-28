// GSAP animations. Everything uses from(), so pages stay fully readable if scripts don't run.
if (window.gsap && window.ScrollTrigger) {
  gsap.registerPlugin(ScrollTrigger);

  // Visitors who ask their device for less motion get a still page.
  gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
    const has = (selector) => document.querySelector(selector);
    gsap.to('.progress', { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: true } });

    if (has('.hero')) {
      const opening = gsap.timeline({ defaults: { ease: 'power4.out', duration: 1, clearProps: 'all' } });
      if (has('.wordmark')) opening.from('.wordmark', { y: 30, scale: 0.94, autoAlpha: 0, duration: 1.1 });
      opening.from('.intro .line', { yPercent: 60, autoAlpha: 0, stagger: 0.1 }, '<0.4')
        .from('.intro p, .bar', { autoAlpha: 0, duration: 0.5 }, '-=0.6');

      // The big sentence lights up word by word as you scroll through it.
      const lede = document.querySelector('.lede');
      lede.replaceChildren(...lede.textContent.split(' ').flatMap((word, i) => {
        const span = document.createElement('span');
        span.textContent = word;
        return i ? [' ', span] : [span];
      }));
      gsap.from('.lede span', {
        opacity: 0.15, stagger: 0.1, ease: 'none',
        scrollTrigger: { trigger: lede, start: 'top 85%', end: 'top 35%', scrub: true },
      });

      gsap.from('.plan', {
        x: -30, autoAlpha: 0, duration: 0.5, stagger: 0.08, clearProps: 'all',
        scrollTrigger: { trigger: '.plans', start: 'top 85%', once: true },
      });
    } else if (has('main .card')) {
      // Inside the app keep it quick, so it never gets in the way of work.
      gsap.from('main .card', { y: 16, autoAlpha: 0, duration: 0.35, stagger: { amount: 0.2 }, clearProps: 'all' });
    }
  });
}
