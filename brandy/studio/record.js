// Films a page that a model wrote: moves its CSS animations to a moment, and collects the pictures
// the app takes of it.
(() => {
  let movie;
  window.record = {
    async start(size) {
      movie = await window.movie(size);
    },
    async seek(ms) {
      for (const animation of document.getAnimations()) {
        animation.pause();
        animation.currentTime = ms;
      }
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    },
    async add(jpeg, index) {
      const picture = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${jpeg}`)).blob());
      await movie.add(picture, index);
      picture.close();
    },
    finish: () => movie.finish(),
  };
})();
