import { supabase } from './croma-supabase.js';
import { protectInternalPage } from './interno-auth.js';
import { loadModuleState } from './interno-store.js';

// V1: apenas consulta os cadastros existentes. Nada neste arquivo altera produtos ou campanhas.
const params = new URLSearchParams(location.search);
const productId = params.get('produto') || '';
const detailMode = params.get('modo') === 'ficha' && /^[a-f0-9-]{36}$/i.test(productId);

if (detailMode) {
  const session = await protectInternalPage({ roles: ['owner', 'manager'] });
  if (!session) throw new Error('Acesso restrito');

  const host = document.getElementById('divulgacaoContent');
  const notice = document.getElementById('divulgacaoNotice');
  const refresh = document.getElementById('divulgacaoRefresh');
  const newCampaignLink = document.getElementById('divulgacaoNewCampaign');
  const tab = document.querySelector('.subnav [data-section="divulgacao"]');
  if (!host || !tab || !notice || !refresh || !newCampaignLink) {
    throw new Error('Interface Divulgação indisponível');
  }

  newCampaignLink.href = '/interno/marketing/?aba=campaigns&produto=' + encodeURIComponent(productId) + '&nova=1';

  const statusNames = {
    rascunho: 'Rascunho',
    aprovacao: 'Em aprovação',
    pronto: 'Pronto para postar',
    publicado: 'Registrado como publicado'
  };
  let loaded = false;
  let loading = false;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }
  function safeUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' ? url.href : '';
    } catch {
      return '';
    }
  }
  function resourceInfo(value) {
    const href = safeUrl(value);
    if (!href) return null;
    const url = new URL(href);
    const path = url.pathname.toLowerCase();
    if (url.hostname === 'docs.google.com' && /\/(document|presentation|spreadsheets)\//.test(path)) {
      return { href, label: 'Abrir documento de referência', kind: 'reference', file: false };
    }
    if (url.hostname === 'drive.google.com' && path.includes('/folders/')) {
      return { href, label: 'Abrir pasta no Drive', kind: 'folder', file: false };
    }
    if (url.hostname === 'drive.google.com' && path.includes('/file/d/')) {
      return { href, label: 'Abrir no Drive para baixar', kind: 'drive-file', file: true };
    }
    if (/\.(png|jpe?g|webp|avif|gif|mp4|webm|pdf)$/.test(path)) {
      return { href, label: 'Visualizar arquivo', kind: 'direct-file', file: true };
    }
    return { href, label: 'Abrir referência vinculada', kind: 'reference', file: false };
  }
  function link(parent, text, url, className) {
    const href = safeUrl(url);
    if (!href) return null;
    const a = element('a', className || 'btn light', text);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    parent.append(a);
    return a;
  }
  function action(parent, text, callback, className) {
    const b = element('button', className || 'btn light', text);
    b.type = 'button';
    b.addEventListener('click', callback);
    parent.append(b);
    return b;
  }
  function message(text, error) {
    notice.textContent = text;
    notice.className = error ? 'status bad' : 'status';
  }
  async function copy(text) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      message('Conteúdo copiado para a área de transferência.');
    } catch {
      message('Não foi possível copiar automaticamente. Selecione e copie o texto exibido.', true);
    }
  }
  async function share(asset, resource) {
    const payload = { title: asset.title || 'Divulgação Croma' };
    if (asset.caption) payload.text = asset.caption;
    // Links privados do Drive nunca são compartilhados automaticamente com clientes.
    if (resource?.kind === 'direct-file') payload.url = resource.href;
    if (resource?.kind === 'direct-file' && typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' && typeof File === 'function') {
      try {
        const response = await fetch(resource.href);
        if (response.ok) {
          const blob = await response.blob();
          const suffix = blob.type === 'video/mp4' ? '.mp4' :
            blob.type === 'video/webm' ? '.webm' :
            blob.type === 'image/jpeg' ? '.jpg' :
            blob.type === 'image/png' ? '.png' : blob.type === 'application/pdf' ? '.pdf' : '.webp';
          const file = new File([blob], 'croma-divulgacao' + suffix, { type: blob.type });
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({ title: payload.title, text: payload.text, files: [file] });
            message('Arquivo enviado à opção de compartilhamento do dispositivo.');
            return;
          }
        }
      } catch (error) {
        if (error?.name === 'AbortError') return;
      }
    }
    if (!payload.text && !payload.url) {
      message('Abra o arquivo no Drive e faça o download para compartilhar a mídia.', true);
      return;
    }
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share(payload);
        message('Compartilhamento aberto no dispositivo.');
        return;
      } catch (error) {
        if (error?.name === 'AbortError') return;
      }
    }
    await copy([payload.text, payload.url].filter(Boolean).join('\n\n'));
  }
  async function downloadPhoto(photo, index) {
    const href = safeUrl(photo.url);
    if (!href) return;
    try {
      const response = await fetch(href);
      if (!response.ok) throw new Error('Download indisponível');
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = element('a');
      a.href = objectUrl;
      a.download = 'croma-produto-' + productId + '-foto-' + (index + 1) + (photo.mime_type === 'image/png' ? '.png' : photo.mime_type === 'image/jpeg' ? '.jpg' : '.webp');
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      message('Download da fotografia iniciado.');
    } catch {
      window.open(href, '_blank', 'noopener');
      message('A imagem foi aberta em outra guia para salvar pelo navegador.');
    }
  }
  async function downloadAsset(asset, resource) {
    try {
      const response = await fetch(resource.href);
      if (!response.ok) throw new Error('Download indisponível');
      const blob = await response.blob();
      const path = new URL(resource.href).pathname.toLowerCase();
      const extension = path.match(/\.(png|jpe?g|webp|avif|gif|mp4|webm|pdf)$/)?.[0] || '.bin';
      const objectUrl = URL.createObjectURL(blob);
      const a = element('a');
      a.href = objectUrl;
      a.download = 'croma-divulgacao-' + (asset.id || 'material').replace(/[^a-z0-9-]/gi, '') + extension;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      message('Download do material iniciado.');
    } catch {
      window.open(resource.href, '_blank', 'noopener');
      message('Material aberto em outra guia para baixar pelo navegador.');
    }
  }
  function cardHeading(title, supporting) {
    const block = element('div', 'divulgacao-section-heading');
    block.append(element('h3', '', title));
    if (supporting) block.append(element('p', 'muted', supporting));
    return block;
  }
  function renderAsset(asset, ready) {
    const card = element('article', 'divulgacao-asset');
    const title = element('h4', '', asset.title || 'Peça sem título');
    card.append(title);
    const status = statusNames[asset.status] || 'Pendente';
    card.append(element('div', 'divulgacao-metadata', [asset.channel, asset.format, status].filter(Boolean).join(' · ')));

    const resource = resourceInfo(asset.drive_url);
    const canva = resourceInfo(asset.canva_url);
    if (resource?.kind === 'direct-file') {
      const ext = new URL(resource.href).pathname.toLowerCase();
      if (/\.(png|jpe?g|webp|avif|gif)$/.test(ext)) {
        const image = element('img', 'divulgacao-asset-preview');
        image.loading = 'lazy';
        image.alt = 'Prévia: ' + (asset.title || 'material');
        image.src = resource.href;
        card.append(image);
      } else if (/\.(mp4|webm)$/.test(ext)) {
        const video = element('video', 'divulgacao-asset-preview');
        video.controls = true;
        video.preload = 'metadata';
        video.src = resource.href;
        card.append(video);
      }
    }
    if (asset.caption) {
      const caption = element('p', 'divulgacao-caption', asset.caption);
      card.append(caption);
    }
    if (resource?.kind === 'drive-file') {
      card.append(element('p', 'divulgacao-hint', 'Arquivo do Drive: abra e baixe a mídia para compartilhar. O link pode ser privado.'));
    } else if (!resource?.file && !canva?.file) {
      card.append(element('p', 'divulgacao-hint', 'Nenhum arquivo final de imagem ou vídeo está vinculado a esta peça; o link disponível pode ser apenas um briefing ou roteiro.'));
    }
    if (!ready) {
      card.append(element('p', 'divulgacao-hint', 'Material ainda não liberado para compartilhamento. Consulte o status no Marketing.'));
    }
    const actions = element('div', 'divulgacao-actions');
    if (resource) link(actions, resource.label, resource.href);
    if (resource?.kind === 'direct-file') action(actions, 'Baixar mídia', () => downloadAsset(asset, resource));
    if (canva) link(actions, 'Abrir no Canva', canva.href);
    if (asset.published_url) link(actions, 'Ver publicação registrada', asset.published_url);
    if (ready && asset.caption) action(actions, 'Copiar legenda', () => copy(asset.caption));
    if (ready && (asset.caption || resource?.kind === 'direct-file')) action(actions, resource?.kind === 'direct-file' ? 'Compartilhar mídia' : 'Compartilhar legenda', () => share(asset, resource));
    card.append(actions);
    return card;
  }
  function renderCampaign(campaign) {
    const card = element('section', 'divulgacao-campaign');
    const head = element('div', 'divulgacao-campaign-head');
    const info = element('div');
    info.append(element('h3', '', campaign.title || 'Campanha sem título'));
    if (campaign.notes) info.append(element('p', 'muted', campaign.notes));
    head.append(info);
    const topActions = element('div', 'divulgacao-actions');
    link(topActions, 'Abrir campanha no Marketing',
      location.origin + '/interno/marketing/?aba=campaigns&campanha=' + encodeURIComponent(campaign.id));
    link(topActions, 'Pasta da campanha', campaign.drive_url);
    head.append(topActions);
    card.append(head);
    const assets = Array.isArray(campaign.assets) ? campaign.assets : [];
    const ready = assets.filter(a => a.status === 'pronto' || a.status === 'publicado');
    const pending = assets.filter(a => a.status !== 'pronto' && a.status !== 'publicado');
    const readyBlock = element('div', 'divulgacao-group');
    readyBlock.append(cardHeading('Prontos para compartilhar', ready.length + ' peça(s) com status liberado'));
    if (ready.length) {
      const grid = element('div', 'divulgacao-assets');
      ready.forEach(asset => grid.append(renderAsset(asset, true)));
      readyBlock.append(grid);
    } else {
      readyBlock.append(element('p', 'divulgacao-empty', 'Nenhuma peça está marcada como pronta ou publicada neste registro.'));
    }
    card.append(readyBlock);
    if (pending.length) {
      const pendingBlock = element('div', 'divulgacao-group');
      pendingBlock.append(cardHeading('Em preparação ou revisão', pending.length + ' peça(s) pendente(s)'));
      const grid = element('div', 'divulgacao-assets');
      pending.forEach(asset => grid.append(renderAsset(asset, false)));
      pendingBlock.append(grid);
      card.append(pendingBlock);
    }
    return card;
  }
  function renderPhotos(photos) {
    const section = element('section', 'divulgacao-photos');
    section.append(cardHeading('Fotos do produto', 'Biblioteca do cadastro. Estas são fotos de referência, não artes publicitárias aprovadas.'));
    if (!photos.length) {
      section.append(element('p', 'divulgacao-empty', 'Nenhuma fotografia ativa vinculada ao cadastro.'));
      return section;
    }
    const grid = element('div', 'divulgacao-photo-grid');
    photos.forEach((photo, index) => {
      const item = element('article', 'divulgacao-photo');
      const image = element('img');
      image.src = safeUrl(photo.url);
      image.alt = photo.alt_text || 'Foto do produto';
      image.loading = 'lazy';
      item.append(image);
      item.append(element('p', 'divulgacao-metadata', photo.is_primary ? 'Foto principal' : 'Foto da galeria'));
      const actions = element('div', 'divulgacao-actions');
      link(actions, 'Visualizar', photo.url);
      action(actions, 'Baixar foto', () => downloadPhoto(photo, index));
      item.append(actions);
      grid.append(item);
    });
    section.append(grid);
    return section;
  }

  function render(campaigns, photos) {
    host.replaceChildren();
    const heading = element('div', 'divulgacao-overview');
    const countAssets = campaigns.reduce((total, c) => total + (Array.isArray(c.assets) ? c.assets.length : 0), 0);
    heading.append(element('p', '', campaigns.length + ' campanha(s) · ' + countAssets + ' peça(s) · ' + photos.length + ' fotografia(s) ativa(s)'));
    host.append(heading);
    const campaignSection = element('div', 'divulgacao-list');
    campaignSection.append(cardHeading('Campanhas deste produto', 'Mesmo cadastro e mesmas peças do módulo Marketing. Sem duplicação.'));
    if (campaigns.length) campaigns.forEach(c => campaignSection.append(renderCampaign(c)));
    else campaignSection.append(element('p', 'divulgacao-empty', 'Nenhuma campanha vinculada a este produto. Use Nova campanha para começar.'));
    host.append(campaignSection);
    host.append(renderPhotos(photos));
  }
  async function load(force) {
    if (loading || (loaded && !force)) return;
    loading = true;
    refresh.disabled = true;
    message('Carregando campanhas e fotografias...');
    try {
      const [records, media] = await Promise.all([
        loadModuleState('marketing_campaigns_v1', []),
        supabase.from('product_media')
          .select('id,url,alt_text,is_primary,ativo,kind,mime_type,ordem')
          .eq('product_id', productId)
          .eq('kind', 'image')
          .eq('ativo', true)
          .order('ordem')
      ]);
      if (media.error) throw media.error;
      const campaigns = (Array.isArray(records) ? records : []).filter(c => c.product_id === productId);
      render(campaigns, media.data || []);
      loaded = true;
      message('Materiais carregados. As aprovações e os links refletem o registro existente no Marketing.');
    } catch (error) {
      message('Não foi possível carregar a divulgação: ' + (error.message || 'erro de consulta') + '. Clique em Atualizar para tentar novamente.', true);
    } finally {
      loading = false;
      refresh.disabled = false;
    }
  }

  document.querySelectorAll('.subnav [data-section]').forEach(button => {
    button.addEventListener('click', () => {
      const isActive = button.dataset.section === 'divulgacao';
      document.body.classList.toggle('divulgacao-tab-active', isActive);
      if (isActive) load(false);
    });
  });
  refresh.addEventListener('click', () => load(true));
  if (params.get('aba') === 'divulgacao') {
    document.querySelectorAll('.subnav [data-section]').forEach(button =>
      button.classList.toggle('active', button === tab));
    document.querySelectorAll('#editor .section').forEach(section =>
      section.classList.toggle('active', section.id === 'divulgacao'));
    document.body.classList.add('divulgacao-tab-active');
    load(false);
  }
}
