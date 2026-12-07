import { supabase } from './croma-supabase.js';
import { protectInternalPage } from './interno-auth.js';
import { loadModuleState } from './interno-store.js';

const query = new URLSearchParams(location.search);
const productId = query.get('produto') || '';
const detailMode = query.get('modo') === 'ficha' && /^[0-9a-f-]{36}$/i.test(productId);
const KEY = 'marketing_campaigns_v1';

if (detailMode) {
  const session = await protectInternalPage({ roles: ['owner', 'manager'] });
  if (!session) throw new Error('Acesso interno restrito');

  const $ = id => document.getElementById(id);
  const host = $('divulgacaoContent');
  const notice = $('divulgacaoNotice');
  const refresh = $('divulgacaoRefresh');
  const newCampaign = $('divulgacaoNewCampaign');
  const tab = document.querySelector('.subnav [data-section="divulgacao"]');
  const panel = $('divulgacao');
  if (!host || !notice || !refresh || !newCampaign || !tab || !panel) {
    throw new Error('Estrutura da aba Divulgação não encontrada');
  }
  // Não sinalizar cadastro do produto como alterado ao interagir com Marketing.
  panel.addEventListener('input', e => e.stopPropagation());
  panel.addEventListener('change', e => e.stopPropagation());
  newCampaign.href = '/interno/marketing/?aba=campaigns&produto=' + encodeURIComponent(productId) + '&nova=1';

  const labels = {
    instagram: 'Instagram', whatsapp: 'WhatsApp', reels: 'Reels',
    site: 'Site', catalogo: 'Catálogo'
  };
  const tabs = ['todos', 'instagram', 'whatsapp', 'reels', 'site', 'catalogo'];
  const statuses = { rascunho: 'Em produção', aprovacao: 'Em revisão', pronto: 'Aprovado', publicado: 'Publicado / reutilizável' };
  const shareText = { instagram: 'Instagram', whatsapp: 'WhatsApp', reels: 'Reels', site: 'Site', catalogo: 'Catálogo' };

  let campaigns = [];
  let photos = [];
  let commercial = {};
  let filter = 'todos';
  let loaded = false;
  let busy = false;
  let activeDialog = null;
  let returnFocus = null;
  let messageTimer = null;

  function node(tag, cls, content) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (content !== undefined) e.textContent = String(content || '');
    return e;
  }
  function text(el, content) { el.append(node('span', '', content)); }
  function safeUrl(value) {
    try {
      const u = new URL(value);
      return u.protocol === 'https:' ? u.href : '';
    } catch { return ''; }
  }
  function driveId(value) {
    const u = safeUrl(value);
    if (!u) return '';
    const m = u.match(/^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)(?:\/|$)/);
    return m ? m[1] : '';
  }
  function mediaFiles(asset) {
    if (Array.isArray(asset.files) && asset.files.length) {
      return asset.files.filter(f => safeUrl(f.drive_url || f.url));
    }
    const old = safeUrl(asset.drive_url);
    return driveId(old) ? [{ id: driveId(old), name: asset.title || 'Arquivo', kind: 'image', drive_url: old }] : [];
  }
  function assetChannels(asset) {
    if (Array.isArray(asset.channels) && asset.channels.length) return asset.channels;
    const ch = String(asset.channel || '').toLowerCase();
    const found = [];
    if (ch.includes('instagram')) found.push('instagram');
    if (ch.includes('reel')) found.push('reels');
    if (ch.includes('whatsapp') || ch.includes('status')) found.push('whatsapp');
    if (ch.includes('site')) found.push('site');
    if (ch.includes('marketplace') || ch.includes('bling')) found.push('catalogo');
    return found.length ? found : ['instagram'];
  }
  function allPieces() {
    const out = [];
    campaigns.forEach(c => (Array.isArray(c.assets) ? c.assets : []).forEach(a => out.push({ campaign: c, asset: a })));
    return out;
  }
  function isFresh(value) {
    const date = Date.parse(value || '');
    return Number.isFinite(date) && Date.now() >= date && Date.now() - date <= 48 * 3600 * 1000;
  }
  function priceChecked() {
    return !!(commercial.product && commercial.stock && commercial.product.ativo &&
      Number(commercial.product.preco) > 0 &&
      Number(commercial.stock.available_stock) > 0 &&
      commercial.stock.source === 'bling' &&
      isFresh(commercial.product.updated_at) && isFresh(commercial.stock.updated_at));
  }
  function blocked(asset) {
    if (!(asset.status === 'pronto' || asset.status === 'publicado')) return true;
    return asset.requires_price_validation === true && !priceChecked();
  }
  function badge(asset) {
    if (asset.requires_price_validation && !priceChecked()) return ['Preço e estoque pendentes', 'block'];
    if (asset.status === 'pronto' || asset.status === 'publicado') return [statuses[asset.status], ''];
    return [statuses[asset.status] || 'Em preparação', 'draft'];
  }
  function notify(value, error = false) {
    notice.textContent = value;
    notice.className = error ? 'status bad' : 'status';
  }
  function say(value, error = false) {
    const msg = $('divulgacaoFeedback') || notice;
    msg.textContent = value;
    msg.className = error ? 'div-toast error' : 'div-toast';
  }
  function button(label, cb, cls = 'btn light') {
    const b = node('button', cls, label);
    b.type = 'button';
    b.addEventListener('click', cb);
    return b;
  }
  function anchor(label, value, cls = 'btn light') {
    const href = safeUrl(value);
    if (!href) return null;
    const a = node('a', cls, label);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  }
  function openDriveLink(file) {
    return safeUrl(file?.drive_url || file?.url);
  }
  function thumbFile(asset) {
    const files = mediaFiles(asset);
    return files.find(f => f.role === 'cover') ||
      files.find(f => f.kind === 'image') || files[0] || null;
  }
  function thumbSrc(file) {
    const id = driveId(openDriveLink(file));
    if (id) return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w1000';
    return file?.kind === 'image' ? safeUrl(file.url) : '';
  }
  function makeThumb(asset) {
    const files = mediaFiles(asset);
    const wrap = node('button', 'div-thumb');
    wrap.type = 'button';
    wrap.setAttribute('aria-label', 'Visualizar ' + (asset.title || 'material'));
    const fallback = node('div', 'div-thumb-fallback');
    fallback.append(node('span', '', files.some(f => f.kind === 'video') ? 'Vídeo de divulgação' : 'Ver mídia'));
    wrap.append(fallback);
    const cover = thumbFile(asset);
    const url = thumbSrc(cover);
    if (url) {
      const img = node('img');
      img.alt = 'Prévia de ' + (asset.title || 'material');
      img.loading = 'lazy';
      img.src = url;
      img.addEventListener('error', () => { img.remove(); });
      wrap.append(img);
    }
    if (files.length > 1) wrap.append(node('span', 'div-thumb-count', files.length + ' arquivos'));
    wrap.addEventListener('click', () => openPreview(asset));
    return wrap;
  }
  function copyValue(value) {
    const str = String(value || '').trim();
    if (!str) return say('Esta peça ainda não possui legenda comercial revisada.', true);
    if (!navigator.clipboard?.writeText) {
      return say('Selecione e copie a legenda na prévia.', true);
    }
    navigator.clipboard.writeText(str)
      .then(() => say('Legenda copiada.'))
      .catch(() => say('Não foi possível copiar automaticamente. Selecione o texto na prévia.', true));
  }
  function shareCaption(value) {
    const str = String(value || '').trim();
    if (!str) return;
    if (typeof navigator.share === 'function') {
      navigator.share({ text: str }).catch(e => {
        if (e.name !== 'AbortError') copyValue(str);
      });
    } else copyValue(str);
  }
  function card(entry) {
    const {asset} = entry;
    const access = !blocked(asset);
    const status = badge(asset);
    const files = mediaFiles(asset);
    const section = node('article', 'div-item');
    section.append(makeThumb(asset));
    const content = node('div', 'div-item-body');
    const label = node('span', 'div-tag' + (status[1] ? ' ' + status[1] : ''), status[0]);
    content.append(label);
    content.append(node('h4', 'div-item-title', asset.title || 'Peça sem título'));
    const channels = assetChannels(asset).map(ch => labels[ch] || ch).join(' · ');
    content.append(node('p', 'div-item-detail', channels + ' · ' + files.length + (files.length === 1 ? ' mídia' : ' mídias')));
    const actions = node('div', 'div-actions');
    actions.append(button('Visualizar', () => openPreview(asset), 'btn light'));
    if (access && asset.caption_publica) {
      actions.append(button('Copiar legenda', () => copyValue(asset.caption_publica), 'btn light'));
    }
    content.append(actions);
    section.append(content);
    return section;
  }
  function campaignLinks(wrapper, campaign) {
    const actions = node('div', 'div-actions');
    const edit = anchor('Editar campanha', location.origin + '/interno/marketing/?aba=campaigns&campanha=' + encodeURIComponent(campaign.id));
    const folder = anchor('Abrir Drive', campaign.drive_url);
    const zip = anchor('Kit completo (ZIP)', campaign.kit_zip_url);
    if (edit) actions.append(edit);
    if (folder) actions.append(folder);
    if (zip) actions.append(zip);
    wrapper.append(actions);
  }
  function render() {
    host.replaceChildren();
    const entries = allPieces().filter(e => filter === 'todos' || assetChannels(e.asset).includes(filter));
    const ready = entries.filter(e => !blocked(e.asset));
    const pending = entries.filter(e => blocked(e.asset));
    const top = node('div', 'div-pro');
    const overview = node('div', 'div-topline');
    const intro = node('div');
    intro.append(node('p', 'div-eyebrow', 'Marketing de produtos'));
    intro.append(node('h3', 'div-title', 'Pronto para divulgar'));
    intro.append(node('p', 'div-summary', 'Escolha um canal, visualize a peça e use a legenda certa.'));
    overview.append(intro);
    const tools = node('div', 'div-actions');
    const marketing = anchor('Painel de Marketing', location.origin + '/interno/marketing/?aba=campaigns');
    if (marketing) tools.append(marketing);
    overview.append(tools);
    top.append(overview);

    const pulse = node('div', 'div-pulse');
    for (const item of [[ready.length, 'Peças liberadas'],[pending.length, 'Aguardando revisão'],[photos.length,'Fotos do produto']]) {
      const cell = node('div');
      cell.append(node('strong','',item[0]));
      cell.append(node('span','',item[1]));
      pulse.append(cell);
    }
    top.append(pulse);

    if (!priceChecked() && entries.some(e => e.asset.requires_price_validation)) {
      const warning = node('div', 'div-warning');
      warning.append(node('strong','', 'Preço e estoque precisam ser reconfirmados'));
      warning.append(node('p','', 'As peças que mostram valores continuam em revisão. O último cadastro e a última posição de estoque do Bling precisam estar atualizados para liberá-las.'));
      top.append(warning);
    }

    const filt = node('div', 'div-filter');
    tabs.forEach(value => {
      const label = value === 'todos' ? 'Todos' : labels[value];
      const b = button(label, () => {filter = value;render();}, filter===value ? 'active' : '');
      b.setAttribute('aria-pressed', filter === value ? 'true' : 'false');
      filt.append(b);
    });
    top.append(filt);

    const good = node('section');
    good.append(node('h3','div-section-title','Materiais liberados'));
    good.append(node('p','div-section-subtitle','Artes sem pendências de aprovação ou preço neste momento.'));
    if (ready.length) {
      const grid = node('div', 'div-grid');
      ready.forEach(entry => grid.append(card(entry)));
      good.append(grid);
    } else good.append(node('p', 'div-empty', 'Nenhuma peça liberada neste canal. Confira os materiais em revisão.'));
    top.append(good);

    if (pending.length) {
      const waiting = node('details', 'div-details');
      waiting.append(node('summary', '', 'Em produção ou revisão (' + pending.length + ')'));
      const grid = node('div', 'div-grid');
      pending.forEach(entry => grid.append(card(entry)));
      waiting.append(grid);
      top.append(waiting);
    }

    if (photos.length) {
      const library = node('details', 'div-details');
      library.append(node('summary', '', 'Fotos originais do produto (' + photos.length + ')'));
      const grid = node('div', 'div-grid');
      photos.forEach((photo,index) => {
        const item = node('article', 'div-item');
        const imageFrame = node('div', 'div-thumb');
        const image = node('img');
        image.src = safeUrl(photo.url);
        image.alt = photo.alt_text || 'Foto do produto';
        image.loading = 'lazy';
        imageFrame.append(image);
        item.append(imageFrame);
        const body = node('div', 'div-item-body');
        body.append(node('h4','div-item-title',photo.is_primary ? 'Foto principal' : 'Foto '+(index+1)));
        const a = anchor('Abrir / salvar foto', photo.url, 'btn light');
        if(a)body.append(a);
        item.append(body);
        grid.append(item);
      });
      library.append(grid);
      top.append(library);
    }
    if (campaigns.length) {
      const foot = node('details', 'div-details');
      foot.append(node('summary','', 'Campanhas e arquivos de produção'));
      campaigns.forEach(c => {
        const row = node('div', 'div-topline');
        const info = node('div');
        info.append(node('h4','div-item-title',c.title || 'Campanha'));
        row.append(info);
        campaignLinks(row,c);
        foot.append(row);
      });
      top.append(foot);
    }
    host.append(top);
  }

  function closeModal() {
    if (activeDialog) activeDialog.remove();
    activeDialog = null;
    document.body.style.overflow = '';
    returnFocus?.focus?.();
    returnFocus = null;
  }
  function modal(title) {
    closeModal();
    returnFocus = document.activeElement;
    const overlay = node('div','div-modal');
    overlay.setAttribute('role','presentation');
    const dialog = node('div','div-dialog');
    dialog.setAttribute('role','dialog');
    dialog.setAttribute('aria-modal','true');
    const heading = node('div','div-dialog-header');
    const h = node('h3','',title);
    h.id = 'divulgacaoModalTitle';
    dialog.setAttribute('aria-labelledby',h.id);
    heading.append(h);
    const close = button('×',closeModal,'div-x');
    close.setAttribute('aria-label','Fechar prévia');
    heading.append(close);
    dialog.append(heading);
    overlay.append(dialog);
    panel.append(overlay);
    activeDialog = overlay;
    document.body.style.overflow = 'hidden';
    overlay.addEventListener('click',e => { if(e.target === overlay) closeModal(); });
    overlay.addEventListener('keydown',e => {
      if(e.key === 'Escape') {e.preventDefault();closeModal();return;}
      if(e.key !== 'Tab') return;
      const elements = [...dialog.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled])')];
      if (!elements.length) return;
      const first = elements[0],last = elements[elements.length-1];
      if(e.shiftKey && document.activeElement===first){e.preventDefault();last.focus();}
      if(!e.shiftKey && document.activeElement===last){e.preventDefault();first.focus();}
    });
    close.focus();
    return dialog;
  }
  function previewFile(parent, file) {
    parent.replaceChildren();
    const href = openDriveLink(file);
    const id = driveId(href);
    if(id){
      const frame = node('iframe');
      frame.title = 'Prévia de ' + (file.name || 'material');
      frame.loading = 'lazy';
      frame.referrerPolicy = 'no-referrer';
      frame.src = 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/preview';
      parent.append(frame);
    } else if(file.kind === 'image' && safeUrl(file.url)){
      const image = node('img');
      image.alt = file.name || 'Arte';
      image.src = safeUrl(file.url);
      parent.append(image);
    } else {
      parent.append(node('p','div-empty','Prévia indisponível. Abra o arquivo original.'));
    }
  }
  function openPreview(asset) {
    const files = mediaFiles(asset);
    const allowed = !blocked(asset);
    const status = badge(asset);
    const dialog = modal(asset.title || 'Publicação');
    const layout = node('div', 'div-dialog-media');
    const left = node('div');
    const stage = node('div', 'div-stage');
    left.append(stage);
    const controls = node('div','div-stage-controls');
    let pos = 0;
    function pick(i) {
      if(!files.length) return;
      pos = (i + files.length) % files.length;
      previewFile(stage, files[pos]);
      controls.replaceChildren();
      if(files.length > 1){
        controls.append(button('Anterior',()=>pick(pos-1)));
        controls.append(node('span','', (pos+1) + ' de ' + files.length));
        controls.append(button('Próximo',()=>pick(pos+1)));
      }
      const open = anchor('Abrir e baixar no Drive',openDriveLink(files[pos]));
      if(open)controls.append(open);
    }
    if(files.length) pick(0);
    else stage.append(node('p','div-empty','Nenhuma mídia final vinculada.'));
    left.append(controls);
    layout.append(left);
    const right = node('div','div-dialog-side');
    right.append(node('span','div-tag'+(status[1]?' '+status[1]:''),status[0]));
    right.append(node('p','div-item-detail',assetChannels(asset).map(c=>shareText[c]||c).join(' · ')));
    if (allowed) {
      const label = node('strong','', 'Legenda para divulgar');
      right.append(label);
      const caption = String(asset.caption_publica || '').trim();
      const content = node('p','div-caption-preview',caption || 'Esta peça não possui legenda pronta.');
      right.append(content);
      if(caption) {
        const actions = node('div','div-actions');
        actions.append(button('Copiar legenda',()=>copyValue(caption),'btn'));
        actions.append(button('Compartilhar texto',()=>shareCaption(caption),'btn light'));
        right.append(actions);
      }
      right.append(button('Registrar publicação',()=>openPublicationModal(asset),'btn light'));
    } else {
      const warning = node('div','div-warning');
      warning.append(node('strong','',asset.requires_price_validation&&!priceChecked()?'Verificação comercial pendente':'Material aguardando aprovação'));
      warning.append(node('p','',asset.requires_price_validation&&!priceChecked()?'Não divulgar a arte com preço sem reconfirmar valor e estoque no Bling.':'Disponível para conferência, mas não liberado para postagem.'));
      right.append(warning);
    }
    if(files.length > 1) {
      right.append(node('p','div-item-detail','Este conjunto inclui '+files.length+' arquivos. Para publicar o carrossel, baixe e selecione todos na ordem.'));
    }
    const feedback = node('p','div-toast');
    feedback.id = 'divulgacaoFeedback';
    right.append(feedback);
    layout.append(right);
    dialog.append(layout);
  }

  function field(parent, label, type, required, value) {
    const holder = node('label','div-field');
    holder.append(node('span','',label));
    const input = node(type === 'textarea' ? 'textarea' : type === 'select' ? 'select' : 'input');
    if(type !== 'textarea' && type !== 'select') input.type = type;
    input.required = !!required;
    if(value) input.value = value;
    holder.append(input);
    parent.append(holder);
    return input;
  }
  function openPublicationModal(asset) {
    if(blocked(asset)) return;
    const dialog = modal('Registrar publicação');
    const content = node('div','div-dialog-side');
    content.append(node('p','div-item-detail','Registre apenas depois de publicar no aplicativo. Isto não envia nada às redes sociais.'));
    const channels = assetChannels(asset);
    const select = field(content,'Onde foi publicado?','select',true);
    channels.forEach(c=>{const opt=node('option','',shareText[c]||c);opt.value=c;select.append(opt)});
    const url = field(content,'Link da publicação (opcional para Status)','url',false);
    const note = field(content,'Comprovação ou observação (obrigatória sem link)','textarea',false);
    note.rows = 3;
    const publishedAt = field(content,'Data e horário da publicação','datetime-local',true);
    const now = new Date();
    const local = new Date(now.getTime()-now.getTimezoneOffset()*60000);
    publishedAt.value = local.toISOString().slice(0,16);
    const actions = node('div','div-actions');
    actions.append(button('Cancelar',closeModal,'btn light'));
    const save = button('Confirmar registro',async()=>{
      if(!publishedAt.value) return say('Informe a data da publicação.',true);
      if(!url.value.trim() && !note.value.trim()) return say('Informe uma observação quando não houver link.',true);
      if(url.value.trim()&&!safeUrl(url.value.trim())) return say('Informe um link HTTPS válido.',true);
      if(!confirm('Confirma que esta publicação já foi realizada no canal informado?')) return;
      save.disabled=true;
      try {
        await registerPublication(asset.id,{channel:select.value,published_url:url.value.trim(),note:note.value.trim(),published_at:new Date(publishedAt.value).toISOString()});
        closeModal();
        say('Publicação registrada após confirmação.');
      } catch(e) {
        say(e.message || 'Não foi possível registrar.','error');
      } finally{save.disabled=false}
    },'btn');
    actions.append(save);
    content.append(actions);
    const feedback=node('p','div-toast');feedback.id='divulgacaoFeedback';content.append(feedback);
    dialog.append(content);
  }
  async function registerPublication(assetId, event) {
    // Escrita otimista: evita sobrescrever edição simultânea do JSON legado.
    const {data:row,error}=await supabase.from('internal_module_state')
      .select('data,updated_at').eq('module_key',KEY).single();
    if(error)throw error;
    const entries=Array.isArray(row.data)?row.data:[];
    const campaign=entries.find(c=>c.product_id===productId && (c.assets||[]).some(a=>a.id===assetId));
    const asset=(campaign?.assets||[]).find(a=>a.id===assetId);
    if(!asset)throw new Error('Material não encontrado. Atualize a ficha.');
    if(blocked(asset))throw new Error('Este material ainda não está liberado.');
    const history=Array.isArray(asset.publication_history)?asset.publication_history:[];
    const alreadyRecorded = history.some(x => x.channel === event.channel && (
      event.published_url
        ? x.published_url === event.published_url
        : !x.published_url && x.published_at === event.published_at && x.note === event.note
    ));
    if (alreadyRecorded) {
      throw new Error('Esta publicação já foi registrada neste canal.');
    }
    const entry = {
      id: crypto.randomUUID(),
      channel: event.channel, published_url:event.published_url,
      published_at:event.published_at, note:event.note,
      recorded_at:new Date().toISOString(), recorded_by:session.user?.id || null,
      method:'manual_confirmed'
    };
    asset.publication_history = [...history,entry];
    asset.status='publicado';
    if(event.published_url)asset.published_url=event.published_url;
    const {data:written,error:writeError}=await supabase.from('internal_module_state')
      .update({data:entries,updated_at:new Date().toISOString()})
      .eq('module_key',KEY).eq('updated_at',row.updated_at)
      .select('module_key');
    if(writeError)throw writeError;
    if(!written?.length)throw new Error('Outra edição foi salva antes desta. Atualize a página e tente novamente.');
    await load(true);
  }

  async function load(force=false) {
    if(busy||(loaded&&!force))return;
    busy=true;
    refresh.disabled=true;
    notify('Carregando materiais...');
    try {
      const [all, p, s, m] = await Promise.all([
        loadModuleState(KEY,[]),
        supabase.from('products').select('id,nome,preco,ativo,updated_at,controls_stock')
          .eq('id',productId).maybeSingle(),
        supabase.from('product_stock_snapshots').select('available_stock,source,updated_at')
          .eq('product_id',productId).eq('source','bling').maybeSingle(),
        supabase.from('product_media').select('id,url,alt_text,kind,ativo,is_primary,mime_type,ordem')
          .eq('product_id',productId).eq('kind','image').eq('ativo',true).order('ordem')
      ]);
      for(const item of [p,s,m])if(item.error)throw item.error;
      campaigns=(Array.isArray(all)?all:[]).filter(c=>c.product_id===productId);
      photos=m.data||[];
      commercial={product:p.data,stock:s.data};
      render();
      loaded=true;
      notify('Materiais atualizados.');
    }catch(e){
      notify('Falha ao carregar a divulgação: '+(e.message||'consulte a conexão')+'. Use Atualizar para tentar novamente.',true);
    }finally{busy=false;refresh.disabled=false}
  }
  document.querySelectorAll('.subnav [data-section]').forEach(b=>{
    b.addEventListener('click',()=>{
      const active=b.dataset.section==='divulgacao';
      document.body.classList.toggle('divulgacao-tab-active',active);
      if(active)load();
    });
  });
  refresh.addEventListener('click',()=>load(true));
  if(query.get('aba')==='divulgacao'){
    document.querySelectorAll('.subnav [data-section]').forEach(b=>b.classList.toggle('active',b===tab));
    document.querySelectorAll('#editor .section').forEach(s=>s.classList.toggle('active',s.id==='divulgacao'));
    document.body.classList.add('divulgacao-tab-active');
    load();
  }
}
