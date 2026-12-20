/* =========================================================
   FLOW WT '27 · Paradas del circuito
   ---------------------------------------------------------
   Aquí solo van los datos que NO salen de la API:
   - nombre de la parada y su número en la ruta
   - continente (para filtros y grupos)
   - coordenadas un poco mar adentro (la API marina
     devuelve null si el punto cae en tierra)
   - orientación de la playa (hacia dónde mira el mar, en grados)
   - búsqueda de Geocoding (localidad, país y nivel administrativo)
   - rutas de las imágenes locales (mapa y bandera)

   Localidad, región, país, zona horaria y todos los datos
   del mar y del viento vienen de las APIs de Open-Meteo.
   ========================================================= */

const PARADAS = [
  {
    id: 'tsurigasaki', numero: 1, nombre: 'Tsurigasaki', continente: 'asia',
    lat: 35.365, lon: 140.420, orientacion: 95,
    geo: { buscar: ['Ichinomiya'], pais: 'JP', region: 'admin1' },
    mapa: 'img/mapas/01-tsurigasaki.svg', bandera: 'img/banderas/jp.svg'
  },
  {
    id: 'cloud-9', numero: 2, nombre: 'Cloud 9', continente: 'asia',
    lat: 9.812, lon: 126.190, orientacion: 90,
    geo: { buscar: ['General Luna'], pais: 'PH', region: 'admin2' },
    mapa: 'img/mapas/02-cloud-9.svg', bandera: 'img/banderas/ph.svg'
  },
  {
    id: 'uluwatu', numero: 3, nombre: 'Uluwatu', continente: 'asia',
    lat: -8.815, lon: 115.060, orientacion: 250,
    geo: { buscar: ['Pecatu', 'Uluwatu', 'Jimbaran'], pais: 'ID', region: 'admin1' },
    mapa: 'img/mapas/03-uluwatu.svg', bandera: 'img/banderas/id.svg'
  },
  {
    id: 'supertubos', numero: 4, nombre: 'Supertubos', continente: 'europa',
    lat: 39.335, lon: -9.375, orientacion: 225,
    geo: { buscar: ['Peniche'], pais: 'PT', region: 'admin1' },
    mapa: 'img/mapas/04-supertubos.svg', bandera: 'img/banderas/pt.svg'
  },
  {
    id: 'zurriola', numero: 5, nombre: 'Zurriola', continente: 'europa',
    lat: 43.335, lon: -1.975, orientacion: 355,
    geo: { buscar: ['San Sebastián', 'Donostia'], pais: 'ES', region: 'admin2' },
    mapa: 'img/mapas/05-zurriola.svg', bandera: 'img/banderas/es.svg'
  },
  {
    id: 'la-graviere', numero: 6, nombre: 'La Gravière', continente: 'europa',
    lat: 43.665, lon: -1.470, orientacion: 270,
    geo: { buscar: ['Hossegor', 'Soorts-Hossegor'], pais: 'FR', region: 'admin2' },
    mapa: 'img/mapas/06-la-graviere.svg', bandera: 'img/banderas/fr.svg'
  },
  {
    id: 'parguito', numero: 7, nombre: 'Parguito', continente: 'america',
    lat: 11.140, lon: -63.830, orientacion: 70,
    geo: { buscar: ['El Agua', 'La Asunción', 'Pampatar'], pais: 'VE', region: 'admin1' },
    mapa: 'img/mapas/07-parguito.svg', bandera: 'img/banderas/ve.svg'
  },
  {
    id: 'varadero', numero: 8, nombre: 'Varadero', continente: 'america',
    lat: 23.175, lon: -81.250, orientacion: 340,
    geo: { buscar: ['Varadero'], pais: 'CU', region: 'admin1' },
    mapa: 'img/mapas/08-varadero.svg', bandera: 'img/banderas/cu.svg'
  },
  {
    id: 'zicatela', numero: 9, nombre: 'Zicatela', continente: 'america',
    lat: 15.845, lon: -97.065, orientacion: 220,
    geo: { buscar: ['Puerto Escondido'], pais: 'MX', region: 'admin1' },
    mapa: 'img/mapas/09-zicatela.svg', bandera: 'img/banderas/mx.svg'
  }
];

const CONTINENTES = {
  asia: 'Asia',
  europa: 'Europa',
  america: 'América'
};
