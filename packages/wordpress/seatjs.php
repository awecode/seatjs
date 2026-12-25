<?php
/**
 * Plugin Name: SeatJS
 * Plugin URI: https://seatjs.com
 * Description: Interactive seat maps as a [seatjs] shortcode and a block.
 * Version: 0.1.0
 * Requires at least: 6.0
 * Requires PHP: 7.4
 * License: PolyForm-Noncommercial-1.0.0
 * License URI: https://polyformproject.org/licenses/noncommercial/1.0.0
 * Text Domain: seatjs
 */

defined( 'ABSPATH' ) || exit;

define( 'SEATJS_VERSION', '0.1.0' );

/**
 * Where @seatjs/core is loaded from: SEATJS_CORE_URL, else a UMD file bundled in assets/, else the
 * ES build on jsDelivr. (jsDelivr serves `.cjs` as application/node with nosniff, so browsers
 * refuse to run its UMD file as a script.)
 */
function seatjs_core_url() {
	$url = defined( 'SEATJS_CORE_URL' ) ? SEATJS_CORE_URL : '';
	foreach ( array( 'assets/seatjs-core.umd.js', 'assets/seatjs-core.umd.cjs' ) as $file ) {
		if ( ! $url && is_readable( __DIR__ . '/' . $file ) ) {
			$url = plugins_url( $file, __FILE__ );
		}
	}
	return apply_filters( 'seatjs_core_url', $url ? $url : 'https://cdn.jsdelivr.net/npm/@seatjs/core/dist/index.js' );
}

/** Register on `init`, so the handles exist even when a block theme renders content before wp_head. */
function seatjs_register() {
	$url  = seatjs_core_url();
	$umd  = (bool) preg_match( '/\.umd\.(min\.)?c?js($|\?)/', $url );
	$deps = array();
	if ( $umd ) {
		wp_register_script( 'seatjs-core', $url, array(), SEATJS_VERSION, true );
		$deps[] = 'seatjs-core';
	}
	wp_register_script( 'seatjs-embed', plugins_url( 'assets/seatjs-embed.js', __FILE__ ), $deps, SEATJS_VERSION, true );
	if ( ! $umd ) {
		wp_add_inline_script( 'seatjs-embed', 'window.seatjsCoreModule=' . wp_json_encode( esc_url_raw( $url ) ) . ';', 'before' );
	}

	wp_register_script(
		'seatjs-editor',
		plugins_url( 'blocks/seatmap/editor.js', __FILE__ ),
		array( 'wp-blocks', 'wp-element', 'wp-block-editor', 'wp-components', 'wp-i18n' ),
		SEATJS_VERSION,
		true
	);
	register_block_type( __DIR__ . '/blocks/seatmap', array( 'render_callback' => 'seatjs_render' ) );
	add_shortcode( 'seatjs', 'seatjs_render' );
}
add_action( 'init', 'seatjs_register' );

/** An http(s) or site-relative URL, or '' for anything else. */
function seatjs_url( $value ) {
	return esc_url_raw( wp_specialchars_decode( trim( (string) $value ) ), array( 'http', 'https' ) );
}

/**
 * Inline JSON, or the name of a custom field on the current post that holds it. Returns an object,
 * or null. Protected (`_`) fields are never read: any author can write a shortcode.
 */
function seatjs_json( $value ) {
	$value = trim( (string) $value );
	if ( '' !== $value && '{' !== $value[0] ) {
		$value = ! is_protected_meta( $value, 'post' ) && get_the_ID() ? get_post_meta( get_the_ID(), $value, true ) : '';
		if ( is_array( $value ) ) {
			$value = wp_json_encode( $value );
		}
	}
	$data = json_decode( (string) $value ); // Not assoc: `{}` must stay an object.
	return is_object( $data ) ? $data : null;
}

/** The one renderer behind both the shortcode and the block. */
function seatjs_render( $atts ) {
	$a = shortcode_atts(
		array(
			'chart'        => '',
			'pricing'      => '',
			'status'       => '',
			'locale'       => '',
			'theme'        => 'auto',
			'height'       => '',
			'max'          => 0,
			'cart'         => false,
			'legend'       => false,
			'popover'      => false,
			'controls'     => true,
			'minimap'      => false,
			'view3d'       => false,
			'checkout_url' => '',
		),
		$atts,
		'seatjs'
	);

	$options = array();
	foreach ( array( 'cart', 'legend', 'popover', 'controls', 'minimap', 'view3d' ) as $key ) {
		$options[ $key ] = filter_var( $a[ $key ], FILTER_VALIDATE_BOOLEAN );
	}
	if ( absint( $a['max'] ) ) {
		$options['maxSelected'] = absint( $a['max'] );
	}
	if ( in_array( $a['theme'], array( 'light', 'dark' ), true ) ) {
		$options['colorScheme'] = $a['theme'];
	}
	if ( in_array( $a['locale'], array( 'en', 'ne' ), true ) ) {
		$options['locale'] = $a['locale'];
	}
	$pricing = seatjs_json( $a['pricing'] );
	if ( $pricing ) {
		$options['pricing'] = $pricing;
	}

	$config = array( 'errorText' => __( 'The seat map could not be loaded.', 'seatjs' ) );
	foreach ( array( 'chart', 'status' ) as $key ) {
		$value = trim( (string) $a[ $key ] );
		if ( '' === $value ) {
			continue;
		}
		if ( preg_match( '#^(https?://|/)#i', $value ) ) {
			$config[ $key . 'Url' ] = seatjs_url( $value );
			continue;
		}
		$data = seatjs_json( $value );
		if ( $data ) {
			$options[ $key ] = $data;
		} elseif ( 'status' === $key ) {
			// Fail closed: without its statuses, sold seats would look available.
			$config['invalid'] = true;
		}
	}
	if ( empty( $options['chart'] ) && empty( $config['chartUrl'] ) ) {
		return current_user_can( 'edit_posts' ) ? '<p>' . esc_html__( 'SeatJS: set a chart (URL, JSON or custom field name).', 'seatjs' ) . '</p>' : '';
	}
	if ( $a['checkout_url'] ) {
		$config['checkoutUrl'] = seatjs_url( $a['checkout_url'] );
	}
	if ( preg_match( '/^(\d+(?:\.\d+)?)(px|vh|em|rem)?$/', trim( (string) $a['height'] ), $m ) ) {
		$config['height'] = $m[1] . ( isset( $m[2] ) ? $m[2] : 'px' );
	}
	$config['options'] = $options;
	$config            = apply_filters( 'seatjs_config', $config, $a );

	wp_enqueue_script( 'seatjs-embed' ); // Only pages that render a map load any script.

	// JSON_HEX_AMP: esc_attr leaves existing entities alone, which would corrupt strings like "&quot;".
	return '<div class="seatjs-wp-map" data-seatjs-config="' . esc_attr( wp_json_encode( $config, JSON_HEX_AMP ) ) . '"></div>';
}
