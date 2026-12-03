/**
 * recursos.test.mjs — Los CSV de recursos/datos/ deben coincidir con content/caso-arneses.json
 * (la fuente única de las cifras del caso). Si falla: node tools/exportar-datos.mjs
 *
 * También comprueba que el sitio los ofrece para descargar (diapositivas «datos-practica-a» y «-b» de la Sesión 0,
 * enlazadas desde el pie del índice) y que ningún contenido manda a los visitantes al repositorio de GitHub.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { generar } from '../tools/exportar-datos.mjs';
import { RAIZ, caso, leerJSON } from './helpers.mjs';

test('los CSV de recursos/datos están al día con el caso de los arneses', () => {
  const esperados = generar();
  assert.ok(esperados.size >= 7, 'se esperan al menos siete archivos (cuatro de la Sesión 1 y tres de la Sesión 3)');
  for (const [ruta, contenido] of esperados) {
    const abs = path.join(RAIZ, ruta);
    assert.ok(existsSync(abs), `falta ${ruta}: ejecuta node tools/exportar-datos.mjs`);
    assert.equal(readFileSync(abs, 'utf8'), contenido, `${ruta} está desactualizado: ejecuta node tools/exportar-datos.mjs`);
  }
});

test('los CSV traen todas las mediciones del caso y empiezan con BOM UTF-8', () => {
  const c = caso();
  const archivos = generar();
  const torque = archivos.get('recursos/datos/arneses-torque.csv');
  const fuerza = archivos.get('recursos/datos/arneses-fuerza-engarzado.csv');
  assert.ok(torque.startsWith('﻿'), 'BOM para que Excel lea los acentos');
  assert.equal(torque.trim().split('\n').length, c.torque.valores.length + 1);
  assert.equal(fuerza.trim().split('\n').length, c.fuerza.valores.length + 1);
});

test('una nota con comas se entrecomilla (CSV válido)', () => {
  const defectos = generar().get('recursos/datos/arneses-defectos.csv');
  assert.match(defectos, /"La guía reporta 162 DPMO[^"]*"/);
});

/** Lee un CSV generado: [encabezados, ...filas] sin BOM (basta para estos archivos: ninguno trae comas dentro de una celda). */
const leer = (ruta) => generar().get(ruta).replace(/^\uFEFF/, '').trim().split('\n').map((l) => l.split(','));

test('Gauge R&R (Sesión 3): 60 lecturas en formato largo, con las medias de operador de la guía (50.39, 50.70 y 50.305 N)', () => {
  const [encabezado, ...filas] = leer('recursos/datos/arneses-gauge-rr-asentamiento.csv');
  assert.deepEqual(encabezado, ['pieza', 'operador', 'repeticion', 'fuerza_N']);
  assert.equal(filas.length, 60); // 10 piezas × 3 operadores × 2 repeticiones
  assert.deepEqual(filas[0], ['1', 'A', '1', '48.2']);
  assert.deepEqual(filas.find((f) => f[0] === '2' && f[1] === 'C' && f[2] === '2'), ['2', 'C', '2', '50.9']); // tabla de la guía, M5 §4
  const media = (op) => {
    const v = filas.filter((f) => f[1] === op).map((f) => Number(f[3]));
    assert.equal(v.length, 20);
    return v.reduce((a, b) => a + b, 0) / v.length;
  };
  assert.ok(Math.abs(media('A') - 50.39) < 1e-9);
  assert.ok(Math.abs(media('B') - 50.7) < 1e-9);
  assert.ok(Math.abs(media('C') - 50.305) < 1e-9); // 50.305 exacto (la guía ya lo escribe así)
});

test('Capacidad (Sesión 3): 50 fuerzas de engarzado de la plantilla, media 181.948 N y ningún valor bajo el LSL de 173 N', () => {
  const [encabezado, ...filas] = leer('recursos/datos/arneses-capacidad-engarzado.csv');
  assert.deepEqual(encabezado, ['medicion', 'fuerza_N']);
  assert.equal(filas.length, 50);
  const v = filas.map((f) => Number(f[1]));
  assert.ok(Math.abs(v.reduce((a, b) => a + b, 0) / 50 - 181.948) < 1e-9);
  assert.ok(Math.min(...v) >= 173);
});

test('Hoja de verificación (Sesión 3): la guía suma 3 defectos (1 por turno) y la plantilla 103 (31, 30 y 42 por turno)', () => {
  const [encabezado, ...filas] = leer('recursos/datos/arneses-hoja-verificacion.csv');
  assert.deepEqual(encabezado, ['escenario', 'categoria', 'turno_1', 'turno_2', 'turno_3', 'total']);
  const guia = filas.filter((f) => f[0].startsWith('Guía'));
  const plantilla = filas.filter((f) => f[0].startsWith('Plantilla'));
  assert.equal(guia.length, 5);
  assert.equal(plantilla.length, 6);
  const suma = (grupo, col) => grupo.reduce((a, f) => a + Number(f[col]), 0);
  assert.deepEqual([2, 3, 4, 5].map((c) => suma(guia, c)), [1, 1, 1, 3]);
  assert.deepEqual([2, 3, 4, 5].map((c) => suma(plantilla, c)), [31, 30, 42, 103]);
  for (const f of filas) assert.equal(Number(f[2]) + Number(f[3]) + Number(f[4]), Number(f[5]), `el total de «${f[1]}» no suma sus turnos`);
});

/* ------------------------------------------------------------------ */
/* Descargas dentro del sitio                                           */
/* ------------------------------------------------------------------ */

const IDS_DESCARGAS = ['datos-practica-a', 'datos-practica-b'];

/** Enlaces de las diapositivas de descargas de la Sesión 0 (en orden de aparición). */
function enlacesDeDescargas() {
  const { slides } = leerJSON('content/sesiones/s0/uso.json');
  return IDS_DESCARGAS.flatMap((id) => {
    const diapositiva = slides.find((s) => s.id === id);
    assert.ok(diapositiva, `falta la diapositiva «${id}» en content/sesiones/s0/uso.json`);
    return diapositiva.bloques.filter((b) => b.tipo === 'enlaces').flatMap((b) => b.items);
  });
}

test('Sesión 0: las diapositivas de descargas ofrecen cada CSV de recursos/datos/, sin faltar ni sobrar', () => {
  const items = enlacesDeDescargas();
  for (const e of items) {
    assert.equal(e.descarga, true, `«${e.texto}» debe llevar "descarga": true para que el navegador lo guarde en vez de abrirlo`);
    assert.ok(!e.href.startsWith('/'), `«${e.href}» debe ser una ruta relativa (con «/» al inicio se rompe en usuario.github.io/repositorio/)`);
    assert.ok(existsSync(path.join(RAIZ, e.href)), `«${e.href}» no existe: ¿cambió el nombre del CSV?`);
    assert.equal(e.texto, path.basename(e.href), 'el texto del enlace debe ser el nombre del archivo que se descarga');
  }
  const enDisco = readdirSync(path.join(RAIZ, 'recursos/datos'))
    .filter((f) => f.endsWith('.csv'))
    .map((f) => `recursos/datos/${f}`)
    .sort();
  assert.deepEqual(items.map((e) => e.href).sort(), enDisco, 'cada CSV de recursos/datos/ debe aparecer exactamente una vez en las diapositivas de descargas (y viceversa)');
});

test('el pie del índice enlaza a la primera diapositiva de descargas', () => {
  const { pie } = leerJSON('content/manifest.json');
  const destino = `sesion.html?s=s0#${IDS_DESCARGAS[0]}`;
  assert.ok((pie?.enlaces ?? []).some((e) => e.href === destino), `el pie debe enlazar a ${destino}`);
});

/** Todos los .json bajo una carpeta (recursivo). */
function jsonsDe(carpeta) {
  return readdirSync(path.join(RAIZ, carpeta), { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? jsonsDe(`${carpeta}/${d.name}`) : d.name.endsWith('.json') ? [`${carpeta}/${d.name}`] : []
  );
}

test('ningún contenido del sitio enlaza a github.com (decisión del autor: los visitantes ven el sitio, no el código)', () => {
  const archivos = jsonsDe('content');
  assert.ok(archivos.length > 10, 'se esperan los JSON de content/ (manifiesto, caso, sesiones y moldes)');
  for (const ruta of archivos) {
    assert.doesNotMatch(readFileSync(path.join(RAIZ, ruta), 'utf8'), /github\.com/i, `${ruta} enlaza a github.com`);
  }
});
