// ==============================
  // VARIÁVEIS GLOBAIS
  // ==============================
  let mapa = null;
  let marcadorUsuario = null;
  let marcadoresUnidades = [];
  let todasUnidades = [];
  let filtroAtivo = 'todos';
  let latUsuario = null;
  let lngUsuario = null;


  // ==============================
  // INICIALIZAÇÃO DO MAPA
  // ==============================
  function inicializarMapa(lat, lng) {
    if (mapa) return;

    mapa = L.map('mapa').setView([lat, lng], 15);

    // Tiles do OpenStreetMap
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19
    }).addTo(mapa);

    colocarMarcadorUsuario(lat, lng);
  }

  function colocarMarcadorUsuario(lat, lng) {
    if (!mapa) return;

    const icone = L.divIcon({
      html: `<div style="
        width: 16px; height: 16px;
        background: var(--azul);
        border: 3px solid white;
        border-radius: 50%;
        box-shadow: 0 0 0 5px rgba(21,96,189,0.25), 0 2px 8px rgba(0,0,0,0.3);
      "></div>`,
      className: '',
      iconSize: [16, 16],
      iconAnchor: [8, 8]
    });

    if (marcadorUsuario) marcadorUsuario.remove();
    marcadorUsuario = L.marker([lat, lng], { icon: icone, zIndexOffset: 1000 })
      .addTo(mapa)
      .bindPopup('<strong>📍 Você está aqui</strong>');
  }

  function centralizarMapa() {
    if (mapa && latUsuario) {
      mapa.flyTo([latUsuario, lngUsuario], 15, { duration: 1 });
    }
  }


  // ==============================
  // GEOLOCALIZAÇÃO
  // ==============================
  function obterLocalizacao() {
    if (!navigator.geolocation) {
      usarLocalizacaoPadrao('GPS não disponível no seu navegador.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      function(posicao) {
        latUsuario = posicao.coords.latitude;
        lngUsuario = posicao.coords.longitude;

        document.getElementById('ponto-gps').className = 'ponto-gps';
        document.getElementById('texto-localizacao').innerHTML = '<strong>Localização obtida</strong> · Buscando endereço…';

        buscarEnderecoReverso(latUsuario, lngUsuario);
        inicializarMapa(latUsuario, lngUsuario);
        buscarUnidades();
      },
      function(erro) {
        const msgs = {
          1: 'Permissão negada. Usando São Paulo como padrão.',
          2: 'GPS indisponível. Usando São Paulo como padrão.',
          3: 'Tempo esgotado. Usando São Paulo como padrão.'
        };
        usarLocalizacaoPadrao(msgs[erro.code] || 'Erro de GPS.');
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  }

  function usarLocalizacaoPadrao(motivo) {
    mostrarToast(motivo);
    document.getElementById('ponto-gps').className = 'ponto-gps erro';
    document.getElementById('texto-localizacao').textContent = 'Tentando localização por IP…';

    // Tenta obter localização aproximada via IP (sem precisão de GPS, mas melhor que centro fixo)
    fetch('https://ipapi.co/json/')
      .then(r => r.json())
      .then(dados => {
        if (dados.latitude && dados.longitude) {
          latUsuario = dados.latitude;
          lngUsuario = dados.longitude;
          const cidade = dados.city || 'Localização aproximada';
          const uf     = dados.region_code || '';
          document.getElementById('texto-localizacao').innerHTML =
            `<strong>📡 ${cidade}${uf ? ', ' + uf : ''}</strong> · via IP (aproximado)`;
        } else {
          throw new Error('sem dados');
        }
      })
      .catch(() => {
        // Último recurso: centro de São Paulo
        latUsuario = -23.5505;
        lngUsuario = -46.6333;
        document.getElementById('texto-localizacao').textContent = 'Localização padrão: São Paulo, SP';
      })
      .finally(() => {
        inicializarMapa(latUsuario, lngUsuario);
        buscarUnidades();
      });
  }

  function atualizarLocalizacao() {
    document.getElementById('ponto-gps').className = 'ponto-gps buscando';
    document.getElementById('texto-localizacao').textContent = 'Atualizando localização…';
    obterLocalizacao();
  }

  function buscarEnderecoReverso(lat, lng) {
    fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&accept-language=pt-BR`)
      .then(r => r.json())
      .then(dados => {
        const a = dados.address || {};
        const rua    = a.road || a.pedestrian || 'Sua localização';
        const cidade = a.city || a.town || a.village || '';
        const uf     = a.state_code || '';
        document.getElementById('texto-localizacao').innerHTML =
          `<strong>${rua}</strong> · ${cidade}${cidade && uf ? ', ' : ''}${uf}`;
      })
      .catch(() => {
        document.getElementById('texto-localizacao').innerHTML =
          '<strong>Localização obtida</strong>';
      });
  }


  // ==============================
  // BUSCA DE UNIDADES (Overpass API)
  // ==============================
  function buscarUnidades() {
    if (!latUsuario) return;

    mostrarSkeleton();
    marcadoresUnidades.forEach(m => m.remove());
    marcadoresUnidades = [];
    todasUnidades = [];

    // Raio de 10km — cobre qualquer bairro de São Paulo a partir da posição real do usuário
    const RAIO = 10000;

    // Query Overpass: inclui node e way (hospitais grandes são mapeados como área/way)
    const query = `
      [out:json][timeout:60][maxsize:134217728];
      (
        node["amenity"="hospital"](around:${RAIO},${latUsuario},${lngUsuario});
        way["amenity"="hospital"](around:${RAIO},${latUsuario},${lngUsuario});
        node["amenity"="clinic"](around:${RAIO},${latUsuario},${lngUsuario});
        way["amenity"="clinic"](around:${RAIO},${latUsuario},${lngUsuario});
        node["amenity"="doctors"](around:${RAIO},${latUsuario},${lngUsuario});
        node["amenity"="pharmacy"](around:${RAIO},${latUsuario},${lngUsuario});
        node["healthcare"="hospital"](around:${RAIO},${latUsuario},${lngUsuario});
        way["healthcare"="hospital"](around:${RAIO},${latUsuario},${lngUsuario});
        node["healthcare"="clinic"](around:${RAIO},${latUsuario},${lngUsuario});
        node["healthcare"="centre"](around:${RAIO},${latUsuario},${lngUsuario});
        way["healthcare"="centre"](around:${RAIO},${latUsuario},${lngUsuario});
        node["healthcare"="pharmacy"](around:${RAIO},${latUsuario},${lngUsuario});
      );
      out center tags;
    `;

    fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: 'data=' + encodeURIComponent(query)
    })
      .then(r => r.json())
      .then(dados => {
        processarResultados(dados.elements || []);
      })
      .catch(() => {
        mostrarErro();
        mostrarToast('Erro ao buscar unidades. Verifique sua conexão.');
      });
  }

  function processarResultados(elementos) {
    const visto = new Set();
    const lista = [];

    elementos.forEach(el => {
      const lat = el.lat ?? el.center?.lat;
      const lng = el.lon ?? el.center?.lon;
      if (!lat || !lng) return;

      const tags = el.tags || {};
      const nome = tags.name || tags['name:pt'] || nomepadrao(tags);
      if (!nome) return;

      // Evitar duplicatas por posição aproximada
      const chave = `${Math.round(lat * 1000)},${Math.round(lng * 1000)}`;
      if (visto.has(chave)) return;
      visto.add(chave);

      const tipo = classificarTipo(tags, nome);
      const dist = calcularDistancia(latUsuario, lngUsuario, lat, lng);

      lista.push({
        id:        el.id,
        nome,
        tipo,
        lat, lng,
        dist,
        distLabel: dist < 1 ? Math.round(dist * 1000) + 'm' : dist.toFixed(1) + 'km',
        caminhadaMin: Math.round(dist / 0.08 * 60 / 60),
        endereco:  montarEndereco(tags),
        telefone:  tags.phone || tags['contact:phone'] || null,
        horario:   tags.opening_hours || null,
        aberto24h: (tags.opening_hours || '').includes('24/7'),
      });
    });

    // Ordena do mais próximo para o mais distante
    lista.sort((a, b) => a.dist - b.dist);
    todasUnidades = lista;

    adicionarMarcadoresMapa(lista);
    renderizarLista();
  }

  function nomepadrao(tags) {
    const a = tags.amenity || tags.healthcare || '';
    if (a === 'hospital')  return 'Hospital';
    if (a === 'clinic' || a === 'centre') return 'Clínica';
    if (a === 'pharmacy')  return 'Farmácia';
    if (a === 'doctors')   return 'Consultório Médico';
    return null;
  }

  function classificarTipo(tags, nome) {
    const a = (tags.amenity || tags.healthcare || '').toLowerCase();
    const n = nome.toLowerCase();

    if (a === 'hospital' || n.includes('hospital')) return 'hospital';
    if (a === 'pharmacy' || n.includes('farmácia') || n.includes('farmacia') || n.includes('drogaria')) return 'farmacia';
    if (n.includes('upa') || n.includes('pronto-socorro') || n.includes('urgência')) return 'outro';
    return 'posto'; // postos, clínicas, UBS, consultórios
  }

  function montarEndereco(tags) {
    const partes = [];
    if (tags['addr:street'])      partes.push(tags['addr:street']);
    if (tags['addr:housenumber']) partes.push(tags['addr:housenumber']);
    if (tags['addr:suburb'])      partes.push(tags['addr:suburb']);
    return partes.join(', ') || 'Endereço não disponível';
  }

  // Fórmula de Haversine para calcular distância entre duas coordenadas
  function calcularDistancia(lat1, lng1, lat2, lng2) {
    const R = 6371; // raio da Terra em km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }


  // ==============================
  // MARCADORES NO MAPA
  // ==============================
  const config = {
    hospital: { cor: '#D63031', emoji: '🏨' },
    posto:    { cor: '#1560BD', emoji: '🏥' },
    farmacia: { cor: '#18A558', emoji: '💊' },
    outro:    { cor: '#E07825', emoji: '🚑' },
  };

  function adicionarMarcadoresMapa(lista) {
    if (!mapa) return;

    lista.slice(0, 150).forEach(u => {
      const c = config[u.tipo] || config.posto;

      const icone = L.divIcon({
        html: `<div style="
          width: 28px; height: 28px;
          background: ${c.cor};
          border-radius: 50% 50% 50% 0;
          transform: rotate(-45deg);
          border: 2.5px solid white;
          box-shadow: 0 2px 8px rgba(0,0,0,0.3);
          display: grid; place-items: center;
        "><span style="transform: rotate(45deg); font-size: 12px;">${c.emoji}</span></div>`,
        className: '',
        iconSize: [28, 28],
        iconAnchor: [14, 28],
        popupAnchor: [0, -30]
      });

      const m = L.marker([u.lat, u.lng], { icon: icone })
        .addTo(mapa)
        .bindPopup(`
          <div style="padding: 8px 10px; min-width: 160px;">
            <strong style="font-size: 13px;">${u.nome}</strong><br>
            <small style="color: #888;">${u.distLabel} de você</small><br>
            <button onclick="abrirModal(${u.id})"
              style="width:100%;margin-top:8px;padding:6px;background:#1560BD;color:white;
              border:none;border-radius:7px;font-size:12px;font-weight:700;cursor:pointer;">
              Ver detalhes
            </button>
          </div>
        `, { maxWidth: 220 });

      marcadoresUnidades.push(m);
    });
  }


  // ==============================
  // RENDERIZAÇÃO DA LISTA
  // ==============================
  const tipoLabel = {
    hospital: 'Hospital',
    posto:    'Posto de Saúde',
    farmacia: 'Farmácia',
    outro:    'UPA / Pronto-socorro'
  };

  function filtrarLista() { renderizarLista(); }

  function selecionarFiltro(btn, filtro) {
    document.querySelectorAll('.filtro').forEach(f => f.classList.remove('ativo'));
    btn.classList.add('ativo');
    filtroAtivo = filtro;
    renderizarLista();
  }

  function renderizarLista() {
    const container = document.getElementById('lista-unidades');
    const busca = (document.getElementById('campo-busca')?.value || '').toLowerCase();

    const lista = todasUnidades.filter(u => {
      const batiuFiltro =
        filtroAtivo === 'todos' ? true :
        filtroAtivo === 'hospital' ? u.tipo === 'hospital' :
        filtroAtivo === 'posto'    ? (u.tipo === 'posto') :
        filtroAtivo === 'farmacia' ? u.tipo === 'farmacia' : true;

      const batiuBusca = !busca ||
        u.nome.toLowerCase().includes(busca) ||
        u.endereco.toLowerCase().includes(busca);

      return batiuFiltro && batiuBusca;
    });

    if (!lista.length && todasUnidades.length === 0) return;

    if (!lista.length) {
      container.innerHTML = `
        <div class="estado-box">
          <div class="icone">🔍</div>
          <h3>Nenhuma unidade encontrada</h3>
          <p>Tente outro filtro ou termo de busca.</p>
        </div>`;
      return;
    }

    container.innerHTML = `
      <div style="padding: 10px 14px 2px; font-size: 12px; font-weight: 600; color: var(--cinza-500);">
        ${lista.length} unidade${lista.length !== 1 ? 's' : ''} encontrada${lista.length !== 1 ? 's' : ''}
      </div>
    `;

    lista.slice(0, 100).forEach(u => {
      const c = config[u.tipo] || config.posto;
      const card = document.createElement('div');
      card.className = 'card';
      card.innerHTML = `
        <div class="card-topo">
          <div class="card-icone ${u.tipo}">${c.emoji}</div>
          <div class="card-info">
            <div class="card-nome">${u.nome}</div>
            <div class="card-tipo ${u.tipo}">${tipoLabel[u.tipo] || 'Unidade de Saúde'}</div>
          </div>
          <div class="card-distancia">
            <div class="dist-valor">${u.distLabel}</div>
            <div class="dist-caminhada">🚶 ~${u.caminhadaMin}min</div>
          </div>
        </div>
        <div class="card-endereco">
          <span>📍</span> ${u.endereco}
        </div>
        <div class="card-botoes">
          <button class="btn-rota ${u.tipo === 'hospital' ? 'hosp' : ''}"
            onclick="abrirRota(${u.id})">
            🗺 Abrir rota
          </button>
          <button class="btn-detalhe" onclick="abrirModal(${u.id})" title="Mais detalhes">ℹ</button>
        </div>
      `;
      container.appendChild(card);
    });
  }

  function mostrarSkeleton() {
    document.getElementById('lista-unidades').innerHTML = `
      <div style="padding: 12px 13px; display: flex; flex-direction: column; gap: 10px;">
        <div class="skeleton"></div>
        <div class="skeleton"></div>
        <div class="skeleton"></div>
      </div>`;
  }

  function mostrarErro() {
    document.getElementById('lista-unidades').innerHTML = `
      <div class="estado-box">
        <div class="icone">📡</div>
        <h3>Falha na conexão</h3>
        <p>Verifique sua internet e tente novamente.</p>
        <button onclick="buscarUnidades()">Tentar novamente</button>
      </div>`;
  }


  // ==============================
  // MODAL DE DETALHES
  // ==============================
  function abrirModal(id) {
    const u = todasUnidades.find(x => x.id === id);
    if (!u) return;

    const c = config[u.tipo] || config.posto;

    document.getElementById('modal-cabecalho').innerHTML = `
      <div class="modal-icone ${u.tipo}">${c.emoji}</div>
      <div style="flex: 1;">
        <div class="modal-titulo">${u.nome}</div>
        <div class="modal-subtitulo ${u.tipo}">${tipoLabel[u.tipo] || 'Unidade de Saúde'}</div>
      </div>
      <button class="btn-fechar" onclick="fecharModal()">×</button>
    `;

    const linhas = [
      ['📍', 'Endereço',   u.endereco],
      ['📏', 'Distância',  `${u.distLabel} — ~${u.caminhadaMin} min a pé`],
      ['🕐', 'Horário',    u.horario || 'Não informado'],
      ...(u.telefone ? [['📞', 'Telefone', `<a href="tel:${u.telefone}" style="color:var(--azul);font-weight:700;">${u.telefone}</a>`]] : []),
      ...(u.aberto24h  ? [['✅', 'Funciona', 'Aberto 24 horas']] : []),
    ];

    document.getElementById('modal-corpo').innerHTML = linhas.map(([icone, label, valor]) => `
      <div class="modal-linha">
        <div class="linha-icone">${icone}</div>
        <div>
          <div class="linha-label">${label}</div>
          <div class="linha-valor">${valor}</div>
        </div>
      </div>
    `).join('');

    document.getElementById('modal-botoes').innerHTML = `
      <button class="btn-rota ${u.tipo === 'hospital' ? 'hosp' : ''}" style="flex:1;"
        onclick="abrirRota(${u.id})">
        🗺 Abrir rota
      </button>
      ${u.telefone ? `
        <button onclick="ligar('${u.telefone}')"
          style="padding: 8px 13px; background: var(--verde-bg); color: var(--verde);
          border: 1.5px solid rgba(24,165,88,0.25); border-radius: 8px;
          font-family: inherit; font-size: 13px; font-weight: 700; cursor: pointer;">
          📞 Ligar
        </button>` : ''}
    `;

    document.getElementById('fundo-modal').classList.add('aberto');
  }

  function fecharModal(evento) {
    if (!evento || evento.target === document.getElementById('fundo-modal')) {
      document.getElementById('fundo-modal').classList.remove('aberto');
    }
  }


  // ==============================
  // ROTAS E LIGAÇÕES
  // ==============================
  function abrirRota(id) {
    const u = todasUnidades.find(x => x.id === id);
    if (!u) return;
    const origem = latUsuario ? `${latUsuario},${lngUsuario}` : '';
    const url = origem
      ? `https://www.google.com/maps/dir/?api=1&origin=${origem}&destination=${u.lat},${u.lng}`
      : `https://www.google.com/maps/?q=${u.lat},${u.lng}`;
    window.open(url, '_blank');
    mostrarToast('Abrindo Google Maps…');
  }

  function ligar(numero) {
    window.location.href = `tel:${numero}`;
  }


  // ==============================
  // TELA DE EMERGÊNCIA
  // ==============================
  function abrirEmergencia() {
    document.getElementById('tela-emergencia').classList.add('visivel');
  }

  function fecharEmergencia() {
    document.getElementById('tela-emergencia').classList.remove('visivel');
  }


  // ==============================
  // ABAS
  // ==============================
  function mudarAba(nome, btn) {
    document.querySelectorAll('.aba').forEach(a => a.classList.remove('ativa'));
    document.querySelectorAll('.painel').forEach(p => p.classList.remove('ativo'));
    btn.classList.add('ativa');
    document.getElementById(`painel-${nome}`).classList.add('ativo');

    // Corrige o tamanho do mapa ao trocar de aba
    if (nome === 'mapa' && mapa) {
      setTimeout(() => mapa.invalidateSize(), 50);
    }
  }


  // ==============================
  // TOAST (notificação rápida)
  // ==============================
  let timerToast;
  function mostrarToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('visivel');
    clearTimeout(timerToast);
    timerToast = setTimeout(() => el.classList.remove('visivel'), 3000);
  }


  // ==============================
  // INICIALIZAÇÃO
  // ==============================
  window.addEventListener('DOMContentLoaded', function() {
    obterLocalizacao();
  });