// Hero video: plays quietly on a loop, stays still for visitors who ask for less motion, and can be paused.
(() => {
  const video = document.querySelector('.reel video');
  const button = document.querySelector('.reel button');
  if (!video || !button) return;
  const label = () => { button.textContent = video.paused ? 'Play video' : 'Pause video'; };
  video.addEventListener('play', label);
  video.addEventListener('pause', label);
  button.addEventListener('click', () => (video.paused ? video.play() : video.pause()));
  label();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) video.play().catch(label);
})();
