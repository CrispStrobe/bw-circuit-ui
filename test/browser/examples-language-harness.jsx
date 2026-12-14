import React from 'react';
import {createRoot} from 'react-dom/client';
import {ExamplesBrowser} from '../../src/components/ExamplesBrowser.jsx';

const examples = [
  {
    id: 'pico2-languages', title: {en: 'Pico 2 language qualification'},
    kind: 'full', authored: 'pico2', devices: ['pico2', 'pico', 'arduino-uno', 'microbit'],
    category: 'basics', difficulty: 1, parts: ['mcu'], benches: {pico: 'pico-bench'},
    variants: [
      {id: 'cpp', label: 'C/C++', availableDevices: ['pico2', 'pico', 'arduino-uno']},
      {id: 'asm', label: 'Assembly', availableDevices: ['pico2']},
      {id: 'python', label: 'MicroPython', availableDevices: ['pico']},
    ],
  },
  {
    id: 'unrestricted-language', title: {en: 'Legacy unrestricted language'},
    kind: 'full', authored: 'pico2', devices: ['pico2', 'arduino-uno'],
    category: 'basics', difficulty: 1, parts: ['mcu'],
    variants: [{id: 'common', label: 'Common language'}],
  },
  {
    id: 'plain-example', title: {en: 'Legacy example without variants'},
    kind: 'full', authored: 'pico2', devices: ['pico2'],
    category: 'basics', difficulty: 1, parts: ['mcu'],
  },
];

window.__exampleLanguageLoads = [];
createRoot(document.getElementById('root')).render(
  <ExamplesBrowser examples={examples} currentDevice="pico2"
    lang={new URLSearchParams(location.search).get('lang') || 'en'}
    onLoadExample={(example, options) => {
      window.__exampleLanguageLoads.push({id: example.id, options});
    }} />
);
