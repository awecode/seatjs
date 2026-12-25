/* Block editor UI in plain wp.element calls: no JSX, no build step. PHP renders the front end. */
(function (wp) {
  'use strict';
  var el = wp.element.createElement;
  var c = wp.components;
  var __ = wp.i18n.__;

  wp.blocks.registerBlockType('seatjs/seatmap', {
    edit: function (props) {
      var a = props.attributes;

      function field(Control, key, label, extra) {
        return el(Control, Object.assign({
          label: label,
          value: a[key],
          onChange: function (value) {
            var next = {};
            next[key] = key === 'max' ? Math.max(0, parseInt(value, 10) || 0) : value;
            props.setAttributes(next);
          },
        }, extra));
      }

      function toggle(key, label) {
        return el(c.ToggleControl, {
          label: label,
          checked: a[key],
          onChange: function (value) {
            var next = {};
            next[key] = value;
            props.setAttributes(next);
          },
        });
      }

      function options(list) {
        return { options: list.map(function (o) { return { value: o[0], label: o[1] }; }) };
      }

      // Only inline JSON can be checked here; URLs and custom field names are resolved later.
      function jsonError(value) {
        if (value.trim().charAt(0) !== '{') return null;
        try {
          JSON.parse(value);
          return null;
        } catch (error) {
          return el(c.Notice, { status: 'error', isDismissible: false }, error.message);
        }
      }

      return el('div', wp.blockEditor.useBlockProps(),
        el(wp.blockEditor.InspectorControls, null,
          el(c.PanelBody, { title: __('Data', 'seatjs') },
            field(c.TextareaControl, 'pricing', __('Pricing JSON or custom field name', 'seatjs'), { help: '{"vip":{"price":100}}' }),
            jsonError(a.pricing),
            field(c.TextareaControl, 'status', __('Status JSON, URL or custom field name', 'seatjs'), { help: '{"A-1":"booked"}' }),
            jsonError(a.status),
            field(c.TextControl, 'checkout_url', __('Checkout URL', 'seatjs'), { type: 'url', help: __('The cart posts the picked seats here.', 'seatjs') })),
          el(c.PanelBody, { title: __('Display', 'seatjs') },
            toggle('cart', __('Cart', 'seatjs')),
            toggle('legend', __('Legend', 'seatjs')),
            toggle('popover', __('Seat popover', 'seatjs')),
            toggle('controls', __('Zoom controls', 'seatjs')),
            toggle('minimap', __('Minimap', 'seatjs')),
            toggle('view3d', __('3D view', 'seatjs')),
            field(c.TextControl, 'height', __('Height', 'seatjs'), { placeholder: '520px' }),
            field(c.TextControl, 'max', __('Maximum seats (0 for no limit)', 'seatjs'), { type: 'number', min: 0 }),
            field(c.SelectControl, 'locale', __('Language', 'seatjs'), options([['', __('Default', 'seatjs')], ['en', 'English'], ['ne', 'नेपाली']])),
            field(c.SelectControl, 'theme', __('Theme', 'seatjs'), options([['auto', __('Auto', 'seatjs')], ['light', __('Light', 'seatjs')], ['dark', __('Dark', 'seatjs')]])))),
        el(c.Placeholder, {
          icon: 'tickets-alt',
          label: __('SeatJS seat map', 'seatjs'),
          instructions: __('Paste chart JSON, a chart URL or a custom field name. The map shows on the published page.', 'seatjs'),
        },
          el('div', { style: { width: '100%' } },
            field(c.TextareaControl, 'chart', __('Chart', 'seatjs'), { rows: 6 }),
            jsonError(a.chart))));
    },
    save: function () {
      return null;
    },
  });
})(window.wp);
