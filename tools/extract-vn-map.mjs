#!/usr/bin/env node
// Tách dữ liệu từ ban-do-viet-nam.html sang js/vn-map-data.js. Chạy lại khi sửa dữ liệu trong file đó:
//     node tools/extract-vn-map.mjs
import fs from 'node:fs';
import vm from 'node:vm';
const ROOT = new URL('../', import.meta.url);
const html = fs.readFileSync(new URL('ban-do-viet-nam.html', ROOT), 'utf8');
const json = id => JSON.parse(html.match(new RegExp(`id="${id}" type="application/json">([\\s\\S]*?)</script>`))[1]);
const array = name => vm.runInNewContext('(' + html.match(new RegExp(`const ${name} = (\\[[\\s\\S]*?\\]);\\n`))[1] + ')', { seaLaw: '' });
const terrain = json('terrain-data');
const data = {
  provinces: json('map-data'),
  projection: terrain.projection,
  rasterBox: terrain.rasterBox,
  elevation: terrain.elevation,
  landBorder: array('landBorder'),
  gulf: array('gulfDms').map(r => { const [a, b, c, d, e, f] = r.split(' ').map(Number); return [d + e / 60 + f / 3600, a + b / 60 + c / 3600]; }),
  coasts: array('offshoreCoasts'),
  places: array('seaPlaces').map(([name, lon, lat, text]) => ({ name, lon, lat, text }))
};
fs.writeFileSync(new URL('js/vn-map-data.js', ROOT), '// TỰ ĐỘNG TẠO bởi tools/extract-vn-map.mjs — không sửa tay.\n(typeof window !== "undefined" ? window : globalThis).TouchAudioVnData = ' + JSON.stringify(data) + ';\n');
console.log(data.provinces.length, 'tỉnh,', data.landBorder.length, 'đoạn biên giới,', data.gulf.length, 'điểm Vịnh Bắc Bộ,', data.places.length, 'đảo');
