/* =========================================================
   FLOW WT '27 · Lógica principal
   ---------------------------------------------------------
   1. Utilidades de fecha y formato
   2. Peticiones a las APIs (Marine, Forecast, Geocoding)
   3. Procesado: veredicto por día y mareas
   4. Navbar, hero y marquesinas
   5. Challenge Circuit (Slick + filtros)
   6. Modal
   7. Multi-Player (comparador)
   8. Arranque
   ========================================================= */

(function ($) {
  "use strict";

  const API = {
    marina: "https://marine-api.open-meteo.com/v1/marine",
    tiempo: "https://api.open-meteo.com/v1/forecast",
    geo: "https://geocoding-api.open-meteo.com/v1/search",
  };
  const ZONA_ESPANA = "Europe/Madrid";
  const NUM_DIAS = 7;
  const SIN_MOVIMIENTO = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;

  const estado = {
    datos: {}, // datos procesados por id de parada
    jugadores: [null, null], // [1P, 2P]
    diaComparador: null,
    modal: { id: null, dia: null, focoPrevio: null },
    filtro: "todas",
    cargado: false,
  };

  /* ---------------------------------------------------------
     1. UTILIDADES
     --------------------------------------------------------- */

  // "YYYY-MM-DDTHH:MM" de ahora mismo en una zona horaria
  function ahoraEn(zona) {
    const partes = new Intl.DateTimeFormat("en-CA", {
      timeZone: zona,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date());
    const p = (tipo) => partes.find((x) => x.type === tipo).value;
    return `${p("year")}-${p("month")}-${p("day")}T${p("hour")}:${p("minute")}`;
  }
  const horaEn = (zona) => ahoraEn(zona).slice(11, 16);
  const hoyEn = (zona) => ahoraEn(zona).slice(0, 10);

  function sumarDias(fecha, n) {
    const d = new Date(fecha + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function sumarMinutos(momento, min) {
    const d = new Date(momento + ":00Z");
    d.setUTCMinutes(d.getUTCMinutes() + min);
    return d.toISOString().slice(0, 16);
  }
  const listaDias = (inicio) =>
    Array.from({ length: NUM_DIAS }, (_, i) => sumarDias(inicio, i));

  // "2026-12-16" → "MIÉ 16"
  function etiquetaDia(fecha) {
    const dia = new Intl.DateTimeFormat("es-ES", {
      weekday: "short",
      timeZone: "UTC",
    })
      .format(new Date(fecha + "T12:00:00Z"))
      .replace(".", "")
      .toUpperCase();
    return `${dia} ${Number(fecha.slice(8, 10))}`;
  }

  const fmtDecimal = new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const dosCifras = (n) => String(n).padStart(2, "0");
  const esNumero = (v) => v !== null && v !== undefined && !isNaN(v);

  function media(valores) {
    const v = valores.filter(esNumero);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }
  // Media de direcciones (los ángulos no se pueden promediar directamente)
  function mediaAngulo(valores) {
    let s = 0,
      c = 0,
      n = 0;
    valores.filter(esNumero).forEach((a) => {
      s += Math.sin((a * Math.PI) / 180);
      c += Math.cos((a * Math.PI) / 180);
      n++;
    });
    if (!n) return null;
    return ((Math.atan2(s, c) * 180) / Math.PI + 360) % 360;
  }
  // Valor más repetido; en empate, el nivel más exigente
  function moda(valores) {
    const orden = REGLAS.NIVELES.map((n) => n.nombre);
    const cuenta = {};
    valores.forEach((v) => {
      cuenta[v] = (cuenta[v] || 0) + 1;
    });
    return Object.keys(cuenta).sort(
      (a, b) => cuenta[b] - cuenta[a] || orden.indexOf(b) - orden.indexOf(a),
    )[0];
  }
  function escapar(texto) {
    return $("<div>")
      .text(texto == null ? "" : texto)
      .html();
  }
  const parada = (id) => PARADAS.find((p) => p.id === id);
  const urlCon = (base, params) =>
    base + "?" + $.param(params).replace(/%2C/g, ",");

  /* ---------------------------------------------------------
     2. PETICIONES
     --------------------------------------------------------- */

  function pedirPrevision() {
    const comun = {
      latitude: PARADAS.map((p) => p.lat).join(","),
      longitude: PARADAS.map((p) => p.lon).join(","),
      timezone: "auto",
      past_days: 1, // cubre la diferencia horaria con España
      forecast_days: 8,
    };
    const marina = $.getJSON(
      urlCon(
        API.marina,
        $.extend({}, comun, {
          hourly:
            "wave_height,wave_period,swell_wave_period,sea_level_height_msl,sea_surface_temperature",
          cell_selection: "sea",
        }),
      ),
    );
    const tiempo = $.getJSON(
      urlCon(
        API.tiempo,
        $.extend({}, comun, {
          hourly: "wind_speed_10m,wind_direction_10m",
          wind_speed_unit: "kmh",
        }),
      ),
    );
    return $.when(marina, tiempo);
  }

  // Geocoding: localidad · región · país. Elige el resultado más cercano a la parada.
  function buscarLugar(p) {
    const resultado = $.Deferred();
    let intento = 0;

    (function siguiente() {
      if (intento >= p.geo.buscar.length) {
        resultado.resolve(null);
        return;
      }
      $.getJSON(API.geo, {
        name: p.geo.buscar[intento++],
        count: 10,
        language: "es",
        format: "json",
        countryCode: p.geo.pais,
      })
        .done((r) => {
          if (!r || !r.results || !r.results.length) {
            siguiente();
            return;
          }
          const distancia = (x) =>
            Math.hypot(x.latitude - p.lat, x.longitude - p.lon);
          const m = r.results
            .slice()
            .sort((a, b) => distancia(a) - distancia(b))[0];
          resultado.resolve({
            lugar: m.name,
            region: m[p.geo.region] || m.admin1 || "",
            pais: m.country || "",
            zona: m.timezone,
          });
        })
        .fail(siguiente);
    })();

    return resultado.promise();
  }

  /* ---------------------------------------------------------
     3. PROCESADO
     --------------------------------------------------------- */

  function procesarParada(p, marina, tiempo, geo) {
    const zona =
      tiempo.timezone || marina.timezone || (geo && geo.zona) || "UTC";
    const mh = marina.hourly;
    const th = tiempo.hourly;

    const viento = {};
    th.time.forEach((t, i) => {
      viento[t] = { vel: th.wind_speed_10m[i], dir: th.wind_direction_10m[i] };
    });

    const horas = mh.time.map((t, i) => {
      const w = viento[t] || {};
      return {
        t: t,
        fecha: t.slice(0, 10),
        hora: Number(t.slice(11, 13)),
        ola: mh.wave_height[i],
        periodo: esNumero(mh.swell_wave_period[i])
          ? mh.swell_wave_period[i]
          : mh.wave_period[i],
        nivelMar: mh.sea_level_height_msl[i],
        agua: mh.sea_surface_temperature[i],
        velViento: esNumero(w.vel) ? w.vel : null,
        dirViento: esNumero(w.dir) ? w.dir : null,
      };
    });

    const porFecha = {};
    horas.forEach((h) => {
      (porFecha[h.fecha] = porFecha[h.fecha] || []).push(h);
    });

    const dias = {};
    Object.keys(porFecha).forEach((f) => {
      dias[f] = resumirDia(porFecha[f], p.orientacion);
    });

    return {
      zona: zona,
      geo: geo,
      dias: dias,
      extremos: calcularExtremos(horas),
    };
  }

  // Veredicto del día: ON si hay al menos 3 horas de luz ON; nivel = el más repetido
  function resumirDia(horas, orientacion) {
    const [ini, fin] = REGLAS.HORAS_LUZ;
    const luz = horas.filter((h) => h.hora >= ini && h.hora <= fin);
    const evaluadas = luz
      .map((h) => evaluarHora(h, orientacion))
      .filter(Boolean);
    if (!evaluadas.length) return null;

    const horasOn = evaluadas.filter((e) => e.on);
    const esOn = horasOn.length >= REGLAS.HORAS_ON_MIN;
    const dir = mediaAngulo(luz.map((h) => h.dirViento));

    return {
      estado: esOn ? "ON" : "OFF",
      nivel: esOn ? moda(horasOn.map((e) => e.nivel)) : "—",
      ola: media(luz.map((h) => h.ola)),
      periodo: media(luz.map((h) => h.periodo)),
      vel: media(luz.map((h) => h.velViento)),
      dir: dir,
      tipo: tipoViento(dir, orientacion),
      agua: media(horas.map((h) => h.agua)),
    };
  }

  // Pleamares y bajamares a partir del nivel del mar horario
  function calcularExtremos(horas) {
    const lista = [];
    for (let i = 1; i < horas.length - 1; i++) {
      const a = horas[i - 1].nivelMar,
        b = horas[i].nivelMar,
        c = horas[i + 1].nivelMar;
      if (!esNumero(a) || !esNumero(b) || !esNumero(c)) continue;
      let tipo = null;
      if (b > a && b >= c) tipo = "pleamar";
      else if (b < a && b <= c) tipo = "bajamar";
      if (!tipo) continue;
      // Ajuste fino entre horas (parábola por los tres puntos)
      const den = a - 2 * b + c;
      const desfase = den ? (0.5 * (a - c)) / den : 0;
      lista.push({
        t: sumarMinutos(horas[i].t, Math.round(desfase * 60)),
        tipo: tipo,
      });
    }
    return lista;
  }

  // Marea: si es hoy, desde ahora; si es otro día, desde las 06:00
  function mareaDe(dato, fecha) {
    const ahora = ahoraEn(dato.zona);
    const desde = fecha === ahora.slice(0, 10) ? ahora : fecha + "T06:00";
    const siguiente = dato.extremos.find((e) => e.t > desde);
    if (!siguiente) return null;
    const sube = siguiente.tipo === "pleamar";
    return {
      hora: siguiente.t.slice(11, 16),
      sube: sube,
      lectura: sube ? "Sube · pleamar" : "Baja · bajamar",
    };
  }

  // Todo lo que se pinta de una parada en un día concreto
  function vista(id, fecha) {
    const dato = estado.datos[id];
    const d = dato && dato.dias[fecha];
    if (!d) return null;

    const iT = clasificar(d.ola, REGLAS.TAMANO);
    const iP = clasificar(d.periodo, REGLAS.PERIODO);
    const iA = clasificar(d.agua, REGLAS.AGUA);
    const marea = mareaDe(dato, fecha);

    return {
      estado: d.estado,
      nivel: d.nivel,
      tamano: {
        valor: esNumero(d.ola) ? fmtDecimal.format(d.ola) : "—",
        unidad: "m",
        lectura: iT === null ? "—" : REGLAS.TAMANO.lecturas[iT],
        relleno: esNumero(d.ola)
          ? Math.min(d.ola / REGLAS.ALTURA_PERSONA, 1)
          : 0,
      },
      periodo: {
        valor: esNumero(d.periodo) ? Math.round(d.periodo) : "—",
        unidad: "s",
        lectura: iP === null ? "—" : REGLAS.PERIODO.lecturas[iP],
        segmentos: iP === null ? 0 : iP + 1,
      },
      viento: {
        valor: esNumero(d.vel) ? Math.round(d.vel) : "—",
        unidad: "km/h",
        lectura: lecturaViento(d.vel, d.tipo),
        dir: d.dir,
      },
      marea: {
        valor: marea ? marea.hora : "—",
        unidad: "",
        lectura: marea ? marea.lectura : "—",
        sube: marea ? marea.sube : true,
      },
      agua: {
        valor: esNumero(d.agua) ? Math.round(d.agua) : "—",
        unidad: "°C",
        lectura: iA === null ? "—" : REGLAS.AGUA.lecturas[iA],
      },
    };
  }

  const hoyDe = (id) => hoyEn(estado.datos[id].zona);
  const estadoHoy = (id) => {
    const v = vista(id, hoyDe(id));
    return v ? v.estado : null;
  };

  function lugarTexto(id) {
    const g = estado.datos[id] && estado.datos[id].geo;
    if (!g) return "";
    return [g.lugar, g.region, g.pais].filter(Boolean).map(escapar).join(" ▪ ");
  }

  /* ---------------------------------------------------------
     4. NAVBAR, HERO Y MARQUESINAS
     --------------------------------------------------------- */

  function iniciarNavbar() {
    const $boton = $(".nav__boton");
    const $menu = $(".nav__menu");

    $boton.on("click", function () {
      const abierto = $boton.attr("aria-expanded") === "true";
      $boton
        .attr("aria-expanded", String(!abierto))
        .attr("aria-label", abierto ? "Abrir menú" : "Cerrar menú");
      $(".nav").toggleClass("is-abierto", !abierto);
      $menu.stop(true).slideToggle(220);
    });

    // Anclas con desplazamiento suave
    $(document).on("click", 'a[href^="#"]', function (e) {
      const destino = $(this).attr("href");
      if (destino.length < 2 || !$(destino).length) return;
      e.preventDefault();
      if ($boton.attr("aria-expanded") === "true") $boton.trigger("click");
      irA(destino);
    });

    $(window).on("resize", function () {
      if (window.innerWidth >= 640) {
        $menu.removeAttr("style");
        $boton.attr("aria-expanded", "false");
        $(".nav").removeClass("is-abierto");
      }
    });
  }

  function irA(selector) {
    // Que la navbar fija no tape el inicio de la sección
    const $destino = $(selector);
    const finNav = $(".nav__pildora")[0].getBoundingClientRect().bottom;
    const relleno = parseInt($destino.css("padding-top"), 10) || 0;
    const y = Math.max(
      $destino.offset().top - Math.max(finNav + 24 - relleno, 0),
      0,
    );
    $("html, body")
      .stop(true)
      .animate({ scrollTop: y }, SIN_MOVIMIENTO ? 0 : 700);
  }

  function actualizarRelojes() {
    $(".js-hora-madrid").text(horaEn(ZONA_ESPANA));
    $(".js-hora-local").each(function () {
      const zona = $(this).data("zona");
      if (zona) $(this).text(horaEn(zona));
    });
  }

  // Duplica el contenido de cada pista para que el bucle no tenga cortes
  function iniciarMarquesinas() {
    $(".marquesina__pista").each(function () {
      const $pista = $(this);
      if (!$pista.data("lista")) {
        $pista.append($pista.children().clone().attr("aria-hidden", "true"));
        $pista.data("lista", true);
      }
      // Misma velocidad en todas las filas (px por segundo)
      const velocidad = $pista.closest(
        ".marquesina__fila--grande, .marquesina-doble",
      ).length
        ? 70
        : 50;
      const mitad = $pista[0].scrollWidth / 2;
      $pista.css("animation-duration", (mitad / velocidad).toFixed(1) + "s");
    });
  }

  /* ---------------------------------------------------------
     5. CHALLENGE CIRCUIT
     --------------------------------------------------------- */

  function mostrarEstadoApi(tipo) {
    const $e = $(".js-estado-api");
    if (tipo === "cargando") {
      $e.removeClass("is-error")
        .show()
        .html(
          '<p class="estado-api__texto"><span class="cargando">Loading</span></p>',
        );
    } else if (tipo === "error") {
      $e.addClass("is-error")
        .show()
        .html(
          '<p class="estado-api__texto">No hemos podido cargar la previsión.</p>' +
            '<button type="button" class="boton-azul js-reintentar">Reintentar</button>',
        );
    } else {
      $e.hide().empty();
    }
  }

  // ON primero; dentro de cada grupo, el orden de la ruta
  function paradasOrdenadas() {
    const peso = (id) => ({ ON: 0, OFF: 1 })[estadoHoy(id)] ?? 2;
    return PARADAS.slice().sort(
      (a, b) => peso(a.id) - peso(b.id) || a.numero - b.numero,
    );
  }

  function htmlTarjeta(p) {
    const dato = estado.datos[p.id];
    const v = vista(p.id, hoyDe(p.id));
    const est = v ? v.estado : "—";
    const on = est === "ON";

    return `
      <div class="slide" data-continente="${p.continente}">
        <article class="tarjeta${on ? "" : " tarjeta--off"}" data-id="${p.id}" tabindex="0" role="button"
          aria-label="${escapar(p.nombre)}: estado ${est}. Ver previsión">
          <p class="tarjeta__numero">PARADA ${dosCifras(p.numero)} / ${dosCifras(PARADAS.length)}</p>
          <h3 class="tarjeta__nombre">${escapar(p.nombre)}</h3>
          <p class="tarjeta__lugar">${lugarTexto(p.id)}</p>
          <p class="tarjeta__hora">
            <span class="mini">Hora local</span>
            <time class="js-hora-local" data-zona="${dato.zona}">${horaEn(dato.zona)}</time>
          </p>
          <img class="tarjeta__mapa" src="${p.mapa}" alt="" loading="lazy">
          <div class="tarjeta__pie">
            <div class="dato-estado">
              <span class="punto ${on ? "punto--on" : "punto--off"}" aria-hidden="true"></span>
              <span class="mini">Estado</span>
              <strong>${est}</strong>
            </div>
            <div class="dato-estado">
              <span class="mini">Nivel</span>
              <strong>${v ? v.nivel : "—"}</strong>
            </div>
            <span class="tarjeta__flecha" aria-hidden="true">→</span>
          </div>
        </article>
      </div>`;
  }

  function iniciarSlider() {
    const $s = $(".js-slider");
    if ($s.hasClass("slick-initialized")) $s.slick("unslick");
    $s.html(paradasOrdenadas().map(htmlTarjeta).join(""));

    $s.slick({
      slidesToShow: 3,
      slidesToScroll: 1,
      infinite: true,
      rows: 0, // sin envoltorios extra (necesario para filtrar)
      speed: SIN_MOVIMIENTO ? 0 : 450,
      prevArrow: $(".js-anterior"),
      nextArrow: $(".js-siguiente"),
      responsive: [
        { breakpoint: 1024, settings: { slidesToShow: 2 } },
        { breakpoint: 640, settings: { slidesToShow: 1 } },
      ],
    });
    aplicarFiltro(estado.filtro);
  }

  function aplicarFiltro(filtro) {
    estado.filtro = filtro;
    $(".selector--filtros .selector__opcion").each(function () {
      const activo = $(this).data("filtro") === filtro;
      $(this)
        .toggleClass("is-activo", activo)
        .attr("aria-pressed", String(activo));
    });

    const $s = $(".js-slider");
    if (!$s.hasClass("slick-initialized")) return;
    $s.slick("slickUnfilter");
    if (filtro !== "todas")
      $s.slick("slickFilter", `[data-continente="${filtro}"]`);
    $s.slick("slickGoTo", 0, true);
  }

  /* ---------------------------------------------------------
     6. MODAL
     --------------------------------------------------------- */

  const MEEPLE =
    "M12 2.4a3 3 0 0 1 2.1 5.15c2.6.45 5.6 1.3 6.9 2.3.75.6.45 1.75-.45 1.95l-4.05.95c.35 2.1 1.6 5.2 2.7 7.2.45.8-.1 1.65-1 1.65h-3.3L12 17.2l-2.9 4.4H5.8c-.9 0-1.45-.85-1-1.65 1.1-2 2.35-5.1 2.7-7.2l-4.05-.95c-.9-.2-1.2-1.35-.45-1.95 1.3-1 4.3-1.85 6.9-2.3A3 3 0 0 1 12 2.4Z";

  const ICONOS = {
    // El agua sube por la figura según la altura media de la ola
    tamano(relleno) {
      const arriba = (21.6 - 19.2 * relleno).toFixed(2);
      return `<svg viewBox="0 0 24 24" aria-hidden="true">
        <defs><clipPath id="clip-figura"><path d="${MEEPLE}"/></clipPath></defs>
        <rect class="icono__agua" x="0" y="${arriba}" width="24" height="24" clip-path="url(#clip-figura)"/>
        <path d="${MEEPLE}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
      </svg>`;
    },
    periodo(segmentos) {
      const barras = [2, 8, 14, 20]
        .map((x, i) => {
          const lleno = i < segmentos;
          return `<rect x="${x - 1.5}" y="4" width="3" height="16" rx=".5"
          fill="${lleno ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.2"/>`;
        })
        .join("");
      return `<svg viewBox="0 0 24 24" aria-hidden="true">${barras}</svg>`;
    },
    // La flecha apunta hacia donde va el viento; gira dentro de un círculo fijo
    viento(dir) {
      const giro = esNumero(dir) ? (dir + 180) % 360 : 0;
      return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="10"/>
        <g transform="rotate(${giro.toFixed(0)} 12 12)"><path d="M12 17V7M8 11l4-4 4 4"/></g>
      </svg>`;
    },
    marea(sube) {
      const d = sube
        ? "M12 12V3M7 8l5-5 5 5M12 15v1.5M12 19.5V21"
        : "M12 12v9M7 16l5 5 5-5M12 9V7.5M12 4.5V3";
      return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
    },
    agua() {
      return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/></svg>`;
    },
    cerrar:
      '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };

  function htmlValor(d) {
    if (d.valor === "—" || !d.unidad)
      return `<span class="valor">${d.valor}</span>`;
    const grande = d.unidad === "°C" ? " unidad--grande" : "";
    return `<span class="valor">${d.valor}<span class="unidad${grande}">&nbsp;${d.unidad}</span></span>`;
  }

  function htmlBloque(etiqueta, icono, d) {
    return `
      <div class="bloque">
        <p class="mini">${etiqueta}</p>
        <div class="bloque__fila"><span class="icono">${icono}</span>${htmlValor(d)}</div>
        <p class="lectura">${escapar(d.lectura)}</p>
      </div>`;
  }

  function htmlDias(dias, activo, idParaPuntos) {
    return dias
      .map((f) => {
        let punto = "";
        if (idParaPuntos) {
          const v = vista(idParaPuntos, f);
          const clase = v
            ? v.estado === "ON"
              ? "punto--on"
              : "punto--off"
            : "punto--nulo";
          punto = `<span class="punto ${clase}" aria-hidden="true"></span>`;
        }
        const sel = f === activo;
        return `<button type="button" class="selector__opcion${sel ? " is-activo" : ""}" data-dia="${f}" aria-pressed="${sel}">${punto}${etiquetaDia(f)}</button>`;
      })
      .join("");
  }

  function pintarModal() {
    const { id, dia } = estado.modal;
    const p = parada(id);
    const dato = estado.datos[id];
    const v = vista(id, dia);
    const on = v && v.estado === "ON";

    const bloques = v
      ? [
          htmlBloque("Tamaño", ICONOS.tamano(v.tamano.relleno), v.tamano),
          htmlBloque("Periodo", ICONOS.periodo(v.periodo.segmentos), v.periodo),
          htmlBloque("Viento", ICONOS.viento(v.viento.dir), v.viento),
          htmlBloque("Marea", ICONOS.marea(v.marea.sube), v.marea),
          htmlBloque("Agua", ICONOS.agua(), v.agua),
        ].join("")
      : '<p class="sin-datos">Sin datos para este día.</p>';

    $(".js-modal-contenido").html(`
      <div class="modal__top">
        <p class="mini">Parada ${dosCifras(p.numero)}/${dosCifras(PARADAS.length)}</p>
        <button type="button" class="cerrar js-cerrar-modal" aria-label="Cerrar">${ICONOS.cerrar}</button>
      </div>

      <div class="modal__cabecera">
        <div class="identidad">
          <img class="bandera" src="${p.bandera}" alt="">
          <div>
            <h2 class="identidad__nombre" id="modal-nombre">${escapar(p.nombre)}</h2>
            <p class="identidad__lugar">${lugarTexto(id)}</p>
          </div>
        </div>
        <div class="resumen">
          <div class="resumen__dato resumen__dato--estado">
            <span class="punto ${on ? "punto--on" : "punto--off"}" aria-hidden="true"></span>
            <span class="mini">Estado</span>
            <strong>${v ? v.estado : "—"}</strong>
          </div>
          <div class="resumen__dato">
            <span class="mini">Nivel</span>
            <strong>${v ? v.nivel : "—"}</strong>
          </div>
          <div class="resumen__dato">
            <span class="mini">Hora local</span>
            <strong><time class="js-hora-local" data-zona="${dato.zona}">${horaEn(dato.zona)}</time></strong>
          </div>
        </div>
      </div>

      <div class="modal__accion">
        <button type="button" class="boton-azul js-retar" data-id="${id}">Retar a otra parada</button>
      </div>

      <div class="selector selector--dias selector--modal" role="group" aria-label="Día de la previsión">
        ${htmlDias(listaDias(hoyDe(id)), dia, id)}
      </div>

      <div class="bloques">${bloques}</div>
    `);
  }

  function abrirModal(id) {
    if (!estado.datos[id]) return;
    estado.modal.id = id;
    estado.modal.dia = hoyDe(id); // siempre empieza en el día de hoy
    estado.modal.focoPrevio = document.activeElement;
    pintarModal();

    const $m = $("#modal");
    $m.removeAttr("hidden");
    $("body").addClass("sin-scroll");
    requestAnimationFrame(() => $m.addClass("is-abierto"));
    $m.find(".cerrar").trigger("focus");
  }

  function cerrarModal(devolverFoco = true) {
    const $m = $("#modal");
    if ($m.attr("hidden") !== undefined) return;
    $m.removeClass("is-abierto");
    $("body").removeClass("sin-scroll");
    setTimeout(() => $m.attr("hidden", ""), SIN_MOVIMIENTO ? 0 : 250);
    if (devolverFoco && estado.modal.focoPrevio)
      $(estado.modal.focoPrevio).trigger("focus");
  }

  /* ---------------------------------------------------------
     7. MULTI-PLAYER
     --------------------------------------------------------- */

  function htmlPersonajes() {
    return Object.keys(CONTINENTES)
      .map(
        (c) => `
      <div class="grupo">
        <p class="mini">${CONTINENTES[c]}</p>
        <div class="grupo__fila">
          ${PARADAS.filter((p) => p.continente === c)
            .map(
              (p) => `
            <button type="button" class="personaje" data-id="${p.id}" aria-pressed="false">
              <span class="personaje__num">${dosCifras(p.numero)}</span>
              <span class="insignia insignia--mini"></span>
              <img class="personaje__mapa" src="${p.mapa}" alt="">
              <span class="personaje__nombre">${escapar(p.nombre)}</span>
            </button>`,
            )
            .join("")}
        </div>
      </div>`,
      )
      .join("");
  }

  // Solo dos a la vez: clic en una elegida la suelta; con las dos ocupadas, cambia el 2P
  function alternarPersonaje(id) {
    const [a, b] = estado.jugadores;
    if (a === id) estado.jugadores = [null, b];
    else if (b === id) estado.jugadores = [a, null];
    else if (!a) estado.jugadores = [id, b];
    else estado.jugadores = [a, id];
    pintarComparador();
  }

  function ponerComo1P(id) {
    const [a, b] = estado.jugadores;
    estado.jugadores = [id, b === id ? (a !== id ? a : null) : b];
  }

  function htmlPanel(jugador) {
    const id = estado.jugadores[jugador - 1];
    const otro = estado.jugadores[jugador === 1 ? 1 : 0];
    const insignia = `<span class="insignia">${jugador}P</span>`;

    if (!id) {
      const texto = otro ? `Esperando a ${jugador}P…` : "Elige una parada";
      return `${insignia}
        <p class="panel__vacio">PRESS START</p>
        <p class="panel__ayuda">${texto}</p>`;
    }

    const p = parada(id);
    const v = estado.cargado ? vista(id, estado.diaComparador) : null;
    const on = v && v.estado === "ON";
    return `${insignia}
      <div class="identidad identidad--panel">
        <img class="bandera" src="${p.bandera}" alt="">
        <h3 class="identidad__nombre">${escapar(p.nombre)}</h3>
      </div>
      <p class="identidad__lugar">${estado.cargado ? lugarTexto(id) : ""}</p>
      <div class="panel__estado">
        <div class="resumen__dato resumen__dato--estado">
          <span class="punto ${on ? "punto--on" : "punto--off"}" aria-hidden="true"></span>
          <span class="mini">Estado</span><strong>${v ? v.estado : "—"}</strong>
        </div>
        <div class="resumen__dato">
          <span class="mini">Nivel</span><strong>${v ? v.nivel : "—"}</strong>
        </div>
      </div>`;
  }

  function htmlTabla() {
    const v1 =
      estado.jugadores[0] && estado.cargado
        ? vista(estado.jugadores[0], estado.diaComparador)
        : null;
    const v2 =
      estado.jugadores[1] && estado.cargado
        ? vista(estado.jugadores[1], estado.diaComparador)
        : null;
    const vacio = { valor: "—", unidad: "", lectura: "" };
    const filas = [
      ["tamano", "Tamaño"],
      ["periodo", "Periodo"],
      ["viento", "Viento"],
      ["marea", "Marea"],
      ["agua", "Agua"],
    ];

    return filas
      .map(([clave, etiqueta]) => {
        const a = v1 ? v1[clave] : vacio;
        const b = v2 ? v2[clave] : vacio;
        return `
        <div class="tabla__fila" role="row">
          <div class="tabla__celda tabla__celda--1p" role="cell">
            <span class="lectura">${escapar(a.lectura)}</span>${htmlValor(a)}
          </div>
          <div class="tabla__etiqueta mini" role="rowheader">${etiqueta}</div>
          <div class="tabla__celda tabla__celda--2p" role="cell">
            ${htmlValor(b)}<span class="lectura">${escapar(b.lectura)}</span>
          </div>
        </div>`;
      })
      .join("");
  }

  function pintarComparador() {
    $(".personaje").each(function () {
      const id = $(this).data("id");
      const pos = estado.jugadores.indexOf(id);
      $(this)
        .toggleClass("is-1p", pos === 0)
        .toggleClass("is-2p", pos === 1)
        .attr("aria-pressed", String(pos !== -1))
        .find(".insignia")
        .text(pos === -1 ? "" : pos + 1 + "P");
    });

    const dias = listaDias(hoyEn(ZONA_ESPANA));
    if (!dias.includes(estado.diaComparador)) estado.diaComparador = dias[0];
    $(".js-dias-comparador").html(htmlDias(dias, estado.diaComparador, null));

    $(".js-panel").each(function () {
      const j = Number($(this).data("jugador"));
      const lleno = Boolean(estado.jugadores[j - 1]);
      $(this).toggleClass("is-vacio", !lleno).html(htmlPanel(j));
    });

    // La tabla solo aparece cuando hay al menos una parada elegida
    const $tabla = $(".js-tabla").html(htmlTabla());
    const duracion = SIN_MOVIMIENTO ? 0 : 250;
    if (estado.jugadores.some(Boolean))
      $tabla.stop(true, true).slideDown(duracion);
    else $tabla.stop(true, true).slideUp(duracion);
  }

  /* ---------------------------------------------------------
     8. ARRANQUE
     --------------------------------------------------------- */

  function cargarDatos() {
    mostrarEstadoApi("cargando");
    $(".challenge").removeClass("is-listo");

    $.when(pedirPrevision(), $.when.apply($, PARADAS.map(buscarLugar)))
      .done(function (prevision, lugares) {
        // prevision = [[marina, estado, xhr], [tiempo, estado, xhr]]
        // lugares   = un resultado de Geocoding por parada (o null)
        if (!Array.isArray(lugares)) lugares = [lugares];
        let marina = prevision[0][0];
        let tiempo = prevision[1][0];
        if (!Array.isArray(marina)) marina = [marina];
        if (!Array.isArray(tiempo)) tiempo = [tiempo];

        try {
          PARADAS.forEach((p, i) => {
            estado.datos[p.id] = procesarParada(
              p,
              marina[i],
              tiempo[i],
              lugares[i] || null,
            );
          });
        } catch (err) {
          console.error(err);
          mostrarEstadoApi("error");
          return;
        }

        estado.cargado = true;
        mostrarEstadoApi("listo");
        $(".challenge").addClass("is-listo");
        iniciarSlider();
        pintarComparador();
        if (window.AOS) AOS.refreshHard();
      })
      .fail(function () {
        mostrarEstadoApi("error");
        $(".js-tabla").html("");
      });
  }

  $(function () {
    iniciarNavbar();
    iniciarMarquesinas();
    actualizarRelojes();
    setInterval(actualizarRelojes, 15000);

    $(".js-personajes").html(htmlPersonajes());
    pintarComparador();

    if (window.AOS)
      AOS.init({
        once: true,
        duration: 600,
        offset: 60,
        disable: SIN_MOVIMIENTO,
      });

    cargarDatos();

    // Challenge
    $(".selector--filtros").on("click", ".selector__opcion", function () {
      aplicarFiltro($(this).data("filtro"));
    });
    $(document).on("click", ".tarjeta", function () {
      abrirModal($(this).data("id"));
    });
    $(document).on("keydown", ".tarjeta", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        abrirModal($(this).data("id"));
      }
    });
    $(document).on("click", ".js-reintentar", cargarDatos);

    // Modal
    $(document).on("click", ".js-cerrar-modal", () => cerrarModal());
    $(document).on("keydown", function (e) {
      if (e.key === "Escape" && $("#modal").hasClass("is-abierto"))
        cerrarModal();
    });
    $("#modal").on("click", ".selector--modal .selector__opcion", function () {
      estado.modal.dia = $(this).data("dia");
      pintarModal();
      $("#modal .selector--modal .is-activo").trigger("focus");
    });
    $(document).on("click", ".js-retar", function () {
      const id = $(this).data("id");
      const dia = estado.modal.dia;
      cerrarModal(false);
      ponerComo1P(id);
      if (listaDias(hoyEn(ZONA_ESPANA)).includes(dia))
        estado.diaComparador = dia;
      pintarComparador();
      irA("#multiplayer");
    });

    // Multi-Player
    $(".js-personajes").on("click", ".personaje", function () {
      alternarPersonaje($(this).data("id"));
    });
    $(".js-dias-comparador").on("click", ".selector__opcion", function () {
      estado.diaComparador = $(this).data("dia");
      pintarComparador();
      $(".js-dias-comparador .is-activo").trigger("focus");
    });

    // Recalcula la velocidad de las marquesinas cuando cargan las fuentes o cambia el ancho
    if (document.fonts && document.fonts.ready)
      document.fonts.ready.then(iniciarMarquesinas);
    let espera;
    $(window).on("resize", function () {
      clearTimeout(espera);
      espera = setTimeout(iniciarMarquesinas, 200);
    });
  });
})(jQuery);
