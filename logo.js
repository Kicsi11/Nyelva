/* Nyelva logo: the "y" is a little plane. Its trail drops out of the tail,
   swings under and around the N, then runs straight along above the word.
   Put <a data-logo href="...">Nyelva</a> on a page and include this file. */
(function () {
  var FONT = '"Bricolage Grotesque", "Helvetica Neue", Arial, sans-serif';
  var canvas;

  function measure(txt, fs) {
    canvas = canvas || document.createElement('canvas').getContext('2d');
    canvas.font = '700 ' + fs + 'px ' + FONT;
    return canvas.measureText(txt).width;
  }

  // Builds the SVG markup. `w` gives the width of a piece of text at the given size.
  function makeSvg(w) {
    var fs = 40;
    var wN = w('N', fs), wy = w('y', fs), wr = w('elva', fs);
    var x0 = 0.55 * fs;                 // left edge of the N
    var x1 = x0 + wN;                   // right edge of the N / left edge of the plane
    var cx = x1 + wy / 2;               // centre line of the plane
    var xr = x1 + wy;                   // where "elva" starts
    var xEnd = xr + wr + 0.15 * fs;     // right end of the straight trail
    var bl = 1.28 * fs;                 // baseline
    var capTop = bl - 0.72 * fs;        // top of the N
    var lineY = capTop - 0.34 * fs;     // height of the straight trail
    var W = xEnd + 0.1 * fs, H = 2.05 * fs;
    var f = function (n) { return Math.round(n * 100) / 100; };

    var trail =
      'M' + f(cx) + ',' + f(bl + 0.2 * fs) +
      ' C' + f(cx) + ',' + f(bl + 0.62 * fs) + ' ' + f(x0 + 0.1 * fs) + ',' + f(bl + 0.66 * fs) + ' ' + f(x0 - 0.18 * fs) + ',' + f(bl + 0.34 * fs) +
      ' C' + f(x0 - 0.5 * fs) + ',' + f(bl - 0.02 * fs) + ' ' + f(x0 - 0.5 * fs) + ',' + f(capTop - 0.28 * fs) + ' ' + f(x0 + 0.1 * fs) + ',' + f(lineY) +
      ' L' + f(xEnd) + ',' + f(lineY);

    var wings =
      'M' + f(cx) + ',' + f(bl - 0.2 * fs) +
      ' L' + f(cx - 0.29 * fs) + ',' + f(bl - 0.54 * fs) +
      ' L' + f(cx - 0.2 * fs) + ',' + f(bl - 0.56 * fs) +
      ' L' + f(cx) + ',' + f(bl - 0.36 * fs) +
      ' L' + f(cx + 0.2 * fs) + ',' + f(bl - 0.56 * fs) +
      ' L' + f(cx + 0.29 * fs) + ',' + f(bl - 0.54 * fs) + ' Z';
    var fins =
      'M' + f(cx) + ',' + f(bl + 0.08 * fs) + ' L' + f(cx - 0.11 * fs) + ',' + f(bl + 0.19 * fs) +
      ' M' + f(cx) + ',' + f(bl + 0.08 * fs) + ' L' + f(cx + 0.11 * fs) + ',' + f(bl + 0.19 * fs);
    var body = 'M' + f(cx) + ',' + f(bl - 0.6 * fs) + ' L' + f(cx) + ',' + f(bl + 0.2 * fs);

    var text = function (x, s) {
      return '<text x="' + f(x) + '" y="' + f(bl) + '" font-family=\'' + FONT + '\' font-weight="700" font-size="' + fs + '" fill="currentColor">' + s + '</text>';
    };

    return {
      width: W, height: H,
      markup:
        '<svg class="logo-svg" viewBox="0 0 ' + f(W) + ' ' + f(H) + '" aria-hidden="true" style="aspect-ratio:' + f(W) + '/' + f(H) + '">' +
        '<path class="trail" pathLength="1" d="' + trail + '" fill="none" stroke="var(--trail,#F0B440)" stroke-width="' + f(0.055 * fs) + '" stroke-linecap="round"/>' +
        text(x0, 'N') +
        '<g class="plane" fill="currentColor" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="' + wings + '" stroke-width="' + f(0.03 * fs) + '"/>' +
        '<path d="' + body + '" fill="none" stroke-width="' + f(0.09 * fs) + '"/>' +
        '<path d="' + fins + '" fill="none" stroke-width="' + f(0.05 * fs) + '"/>' +
        '</g>' +
        text(xr, 'elva') +
        '</svg>'
    };
  }

  if (typeof window !== 'undefined') window.NyelvaLogo = { makeSvg: makeSvg };
  if (typeof document === 'undefined' || !document.querySelectorAll) return;

  var css = document.createElement('style');
  css.textContent =
    '.logo-svg{height:var(--logo-h,44px);width:auto;display:block;overflow:visible}' +
    '.logo-svg .trail{stroke-dasharray:1;stroke-dashoffset:0}' +
    '.logo-svg.play .trail{animation:lg-draw 2.4s cubic-bezier(.5,0,.3,1) both}' +
    '.logo-svg.play .plane{animation:lg-take 1s ease-out both;transform-box:fill-box;transform-origin:50% 50%}' +
    '@keyframes lg-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}' +
    '@keyframes lg-take{from{transform:translateY(-6px) rotate(-14deg)}to{transform:none}}' +
    '@media (prefers-reduced-motion:reduce){.logo-svg .trail,.logo-svg .plane{animation:none!important}}';
  document.head.appendChild(css);

  function render() {
    document.querySelectorAll('[data-logo]').forEach(function (host) {
      var out = makeSvg(measure);
      host.setAttribute('aria-label', 'Nyelva');
      host.innerHTML = out.markup;
      var svg = host.firstChild;
      var play = function () {
        svg.classList.remove('play');
        void svg.getBoundingClientRect();
        svg.classList.add('play');
      };
      host.addEventListener('mouseenter', play);
      play();
    });
  }

  var fontReady = document.fonts && document.fonts.load
    ? document.fonts.load('700 40px "Bricolage Grotesque"') : Promise.resolve();
  Promise.race([fontReady, new Promise(function (r) { setTimeout(r, 2000); })]).then(render, render);
})();
