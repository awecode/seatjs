/* Mounts every .seatjs-wp-map that seatjs.php printed. Plain script: no build step. */
(function () {
  'use strict';

  function getJson(url) {
    return fetch(url, { cache: 'no-store', credentials: 'same-origin' }).then(function (res) {
      if (!res.ok) throw new Error(url + ': HTTP ' + res.status);
      return res.json();
    });
  }

  // A UMD script defines window.SeatJS; otherwise import the ES build seatjs.php named.
  function loadCore(locale) {
    if (window.SeatJS) return Promise.resolve(window.SeatJS);
    var url = new URL(window.seatjsCoreModule, document.baseURI);
    return Promise.all([import(url.href), locale === 'ne' ? import(new URL('locales/ne.js', url).href) : {}]).then(function (mods) {
      return Object.assign({}, mods[0], mods[1]);
    });
  }

  function emit(el, name, detail) {
    return el.dispatchEvent(new CustomEvent(name, { bubbles: true, cancelable: true, detail: detail }));
  }

  // POST the picks. No prices: the server must price them itself.
  function checkout(url, detail) {
    var target = new URL(url, document.baseURI);
    if (target.protocol !== 'https:' && target.protocol !== 'http:') return;
    var form = document.createElement('form');
    form.method = 'post';
    form.action = target.href;
    function add(name, value) {
      var input = document.createElement('input');
      input.type = 'hidden';
      input.name = name;
      input.value = value;
      form.appendChild(input);
    }
    detail.seatIds.forEach(function (id) { add('seats[]', id); });
    Object.keys(detail.areas || {}).forEach(function (label) { add('areas[' + label + ']', detail.areas[label]); });
    Object.keys(detail.ticketTypes).forEach(function (id) { add('ticket_types[' + id + ']', detail.ticketTypes[id]); });
    document.body.appendChild(form);
    form.submit();
    form.remove();
  }

  function mount(el) {
    var config;
    function fail(error) {
      console.error('SeatJS:', error);
      el.textContent = (config && config.errorText) || 'The seat map could not be loaded.';
      el.setAttribute('role', 'alert');
    }
    try {
      config = JSON.parse(el.getAttribute('data-seatjs-config'));
    } catch (error) {
      return fail(error);
    }
    if (config.invalid) return fail(new Error('the status setting is not a JSON object, URL or custom field'));
    var opts = config.options;

    Promise.all([
      loadCore(opts.locale),
      config.chartUrl ? getJson(config.chartUrl) : opts.chart,
      config.statusUrl ? getJson(config.statusUrl) : opts.status,
    ])
      .then(function (loaded) {
        var SeatJS = loaded[0];
        opts.chart = loaded[1];
        if (loaded[2]) opts.status = loaded[2];
        var errors = SeatJS.validateChart(opts.chart);
        if (errors.length) throw new Error('invalid chart ' + JSON.stringify(errors));
        if (opts.locale === 'ne') opts.strings = SeatJS.ne;

        var map = new SeatJS.SeatMap(el, opts);
        el.seatjsMap = map;
        if (config.height) {
          Object.assign(el.querySelector('.seatjs-viewport').style, {
            blockSize: config.height,
            minBlockSize: '0',
            maxBlockSize: 'none',
            maxInlineSize: '100%',
            aspectRatio: 'auto',
          });
        }
        map.on('change', function (e) {
          emit(el, 'seatjs:change', Object.assign({ map: map, seatIds: map.selected }, e));
        });
        map.on('submit', function (e) {
          var detail = Object.assign({ map: map, seatIds: map.selected }, e);
          if (emit(el, 'seatjs:submit', detail) && config.checkoutUrl) checkout(config.checkoutUrl, detail);
        });
      })
      .catch(fail);
  }

  function mountAll() {
    document.querySelectorAll('.seatjs-wp-map:not([data-seatjs-mounted])').forEach(function (el) {
      el.setAttribute('data-seatjs-mounted', '');
      mount(el);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountAll);
  else mountAll();
})();
