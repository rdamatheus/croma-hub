import {requireStaff} from '/js/interno-auth.js';
import {supabase} from '/js/croma-supabase.js';
import {initGuided,attachGuided} from './entrevista-guiada.js?v=20261201';

import {initWebRecruitment,siteApplication} from './site-candidaturas.js';

const el = id => document.getElementById(id);
const candidates = () => supabase.from('recruitment_candidates');
const resumes = () => supabase.from('recruitment_resumes');
const interviews = () => supabase.from('recruitment_interviews');
const etapas = {
  pendente: 'Etapa não informada',
  nao_selecionada: 'Não selecionada',
  pre_selecionada: 'Pré-selecionada',
  selecionada: 'Selecionada'
};
function opcoesDeEtapa() {
  return Object.entries(etapas).map(([valor, nome]) => new Option(nome, valor));
}
el('filtro').replaceChildren(new Option('Todas as etapas',''), ...opcoesDeEtapa());
let offset = 0, selected, submit, busy = false;
function checked(result) {
  if (result.error) throw new Error('Não foi possível confirmar a operação. Verifique o acesso e a conexão.');
  return result.data;
}
function report(error) { el('status').textContent = error.message; }
function openForm(title, fields, action) {
  el('acao').textContent = title;
  el('campos').innerHTML = fields;
  el('aviso').textContent = '';
  el('salvar').textContent = 'Confirmar';
  submit = action;
  el('modal').showModal();
}
el('cancelar').onclick = () => el('modal').close();
el('modal').oncancel = event => { if (busy) event.preventDefault(); };
el('form').onsubmit = async event => {
  event.preventDefault();
  if (busy) return;
  busy = true;
  el('cancelar').disabled = el('salvar').disabled = true;
  try {
    if (await submit() === false) return;
    el('modal').close();
    el('status').textContent = 'Registro salvo.';
  } catch (error) { el('aviso').textContent = error.message; }
  finally { busy = el('cancelar').disabled = el('salvar').disabled = false; }
};
async function loadOpenings(preferred) {
  const options = [];
  for (let start = 0; ; start += 100) {
    const rows = checked(await supabase.from('recruitment_openings').select('titulo').order('titulo').range(start,start+99));
    options.push(...rows.map(row => new Option(row.titulo,row.titulo)));
    if (rows.length < 100) break;
  }
  el('vaga').replaceChildren(...options);
  if (preferred) el('vaga').value = preferred;
  await changeOpening();
}
async function changeOpening() {
  ++requestNumber;
  selected = null;
  el('quantidade').textContent = '';
  el('filtro').disabled = !el('vaga').value;
  el('ficha').hidden = true;
  el('lista').replaceChildren();
  el('mais').hidden = true;
  el('adicionar').disabled = !el('vaga').value;
  el('importar').disabled = !el('vaga').value;
  if (el('vaga').value) await loadList(true);
  else el('lista').textContent = 'Crie uma vaga para começar.';
}
el('vaga').onchange = () => {
  el('filtro').value = '';
  changeOpening().catch(report);
};
el('filtro').onchange = () => changeOpening().catch(report);
el('nova').onclick = () => {
  let saved = false;
  openForm('Nova vaga','<label>Título da vaga<input id="novoTitulo" required maxlength="120"></label>',async () => {
    const titulo = el('novoTitulo').value.trim();
    if (!titulo) throw new Error('Informe o título da vaga.');
    if (!saved) {
      const result = await supabase.from('recruitment_openings').insert({titulo});
      if (result.error?.code === '23505') throw new Error('Essa vaga já existe. Selecione-a na lista.');
      checked(result);
      saved = true;
      el('novoTitulo').readOnly = true;
    }
    await loadOpenings(titulo);
  });
};
let requestNumber = 0;
async function loadList(reset) {
  const request = ++requestNumber;
  const vaga = el('vaga').value;
  el('mais').disabled = true;
  try {
    const start = reset ? 0 : offset;
    let query = candidates().select('id,nome,vaga,etapa,recruitment_web_applications(candidate_id)',{count:'exact'}).eq('vaga',vaga);
    const etapa = el('filtro').value;
    if (etapa) query = query.eq('etapa',etapa);
    const result = await query.order('created_at').order('id').range(start,start+49);
    const rows = checked(result);
    if (request !== requestNumber || vaga !== el('vaga').value) return;
    el('quantidade').textContent = 'Candidaturas nesta visualização: ' + result.count;
    if (reset) el('lista').replaceChildren();
    for (const row of rows) {
      const button = document.createElement('button');
      button.textContent = row.nome + ' · ' + etapas[row.etapa] + (row.recruitment_web_applications?.candidate_id || row.recruitment_web_applications?.length ? ' · Site' : '');
      button.onclick = () => showCandidate(row).catch(report);
      const li = document.createElement('li');
      li.append(button); el('lista').append(li);
    }
    offset = start + rows.length;
    el('mais').hidden = offset >= result.count;
    if (!offset) el('lista').textContent = etapa ? 'Nenhuma candidatura nesta etapa.' : 'Nenhuma candidatura nesta vaga.';
  } finally { if (request === requestNumber) el('mais').disabled = false; }
}
async function showCandidate(row) {
  selected = row;
  el('ficha').hidden = true;
  el('webApplication').replaceChildren();
  const [doc, notes, web] = await Promise.all([
    resumes().select('candidate_id').eq('candidate_id',row.id).maybeSingle(),
    interviews().select('created_at,observacao').eq('candidate_id',row.id).order('created_at',{ascending:false}),
    siteApplication(row.id)
  ]);
  const hasResume = !!checked(doc);
  const history = checked(notes);
  if (selected !== row) return;
  el('webApplication').replaceChildren(web);
  if (web.childElementCount && row.etapa === 'pendente') {
    const hint = document.createElement('p');
    hint.textContent = 'Para iniciar a entrevista guiada, revise a candidatura e confirme a pré-seleção. A decisão é do Proprietário.';
    const preselect = document.createElement('button');
    preselect.type = 'button';
    preselect.textContent = 'Pré-selecionar para entrevista';
    preselect.onclick = () => {
      if (selected !== row) return;
      let saved = false;
      openForm('Confirmar pré-seleção', '<p>Confirmar a pré-seleção desta candidatura? A entrevista guiada ficará disponível na ficha.</p>', async () => {
        if (!saved) {
          const updated = checked(await candidates().update({etapa:'pre_selecionada'}).eq('id',row.id).eq('vaga',row.vaga).eq('etapa','pendente').select('id,nome,vaga,etapa').maybeSingle());
          if (!updated) throw new Error('A etapa mudou. Atualize a ficha antes de continuar.');
          saved = true;
        }
        el('filtro').value = '';
        await loadList(true);
        await showCandidate({...row,etapa:'pre_selecionada'});
      });
    };
    el('webApplication').append(hint,preselect);
  }
  el('titulo').textContent = row.nome + ' · ' + row.vaga;
  el('etapaAtual').textContent = 'Etapa: ' + etapas[row.etapa];
  el('anexar').hidden = hasResume; el('baixar').hidden = !hasResume;
  el('historico').replaceChildren();
  for (const item of history) {
    const li = document.createElement('li');
    li.textContent = new Date(item.created_at).toLocaleString('pt-BR') + ' — ' + item.observacao;
    el('historico').append(li);
  }
  if (!history.length) el('historico').textContent = 'Nenhuma entrevista registrada.';
  attachGuided(row,()=>showCandidate(row));
  el('ficha').hidden = false;
}
el('mais').onclick = () => loadList(false).catch(report);
function chaveNome(nome) {
  return nome.normalize('NFD').replace(/\p{M}/gu, '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
}

async function conferirNomes(vaga, nome) {
  const chave = chaveNome(nome);
  const matches = [];
  for (let start = 0; ; start += 100) {
    const rows = checked(await candidates().select('id,nome,vaga,etapa').eq('vaga', vaga)
      .order('id').range(start, start + 99));
    matches.push(...rows.filter(row => chaveNome(row.nome) === chave));
    if (rows.length < 100) return matches;
  }
}

el('adicionar').onclick = () => {
  const vaga = el('vaga').value;
  if (!vaga) return;
  const id = crypto.randomUUID();
  let reviewed, saved;
  openForm('Adicionar candidatura · ' + vaga,
    '<label>Nome completo<input id="nomeIndividual" maxlength="180" required></label><div id="coincidencias"></div>',
    async () => {
      const input = el('nomeIndividual');
      const nome = input.value.trim();
      if (!nome) throw new Error('Informe o nome completo.');
      input.readOnly = true;
      if (!saved) {
        const matches = await conferirNomes(vaga, nome);
        const own = matches.find(row => row.id === id);
        const signature = JSON.stringify(matches.map(row => row.id));
        if (own) saved = own;
        else if (signature !== reviewed) {
          reviewed = signature;
          const area = el('coincidencias');
          area.replaceChildren();
          for (const row of matches) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = 'Abrir ficha · ' + row.nome + ' · ' + etapas[row.etapa];
            button.onclick = () => {
              if (busy) return;
              el('modal').close();
              showCandidate(row).catch(report);
            };
            area.append(button);
          }
          el('aviso').textContent = matches.length
            ? 'Há fichas com este nome. Confira antes de cadastrar. Em caso de dúvida, cancele.'
            : 'Nenhuma ficha com este nome foi encontrada nesta vaga.';
          el('salvar').textContent = matches.length ? 'Confirmar que é outra pessoa e cadastrar' : 'Cadastrar';
          return false;
        } else {
          saved = checked(await candidates().insert({id, nome, vaga}).select('id,nome,vaga,etapa').single());
        }
      }
      el('filtro').value = '';
      await loadList(true);
      await showCandidate(saved);
    });
  el('salvar').textContent = 'Conferir nome';
};
el('importar').onclick = () => {
  const vaga = el('vaga').value;
  if (!vaga) return;
  let imported = false, previousFile, ids;
  openForm('Importar para ' + vaga,'<label>Planilha Excel (.xlsx), até 2 MB<input id="arquivo" type="file" accept=".xlsx" required></label><p>Use a aba Candidatos (ou a primeira aba) com a coluna Nome, Nome completo ou Candidata. Confira se todas as linhas pertencem à vaga selecionada. Somente o nome será importado. Até 250 linhas por arquivo.</p>', async () => {
    if (!imported) {
      const file = el('arquivo').files[0];
      if (file.size > 2097152) throw new Error('Selecione uma planilha de até 2 MB.');
      let rows;
      try {
        const sheets = await window.readXlsxFile(file,{getSheets:true});
        const selectedSheet = sheets.find(sheet => sheet.name === 'Candidatos');
        rows = await window.readXlsxFile(file,{sheet:selectedSheet?.name || 1});
      } catch { throw new Error('Não foi possível ler a planilha XLSX.'); }
      const [header,...lines] = rows;
      const index = header?.findIndex(v => ['nome','nome completo','candidata','candidato'].includes(String(v).trim().toLowerCase().replaceAll('_',' ')));
      if (!(index >= 0) || !lines.length || lines.length > 250) throw new Error('Confira o cabeçalho e a quantidade de linhas.');
      if (file !== previousFile) {
        ids = lines.map(() => crypto.randomUUID());
        previousFile = file;
      }
      const data = lines.map((line,i) => {
        const nome = line[index];
        if (typeof nome !== 'string' || !nome.trim() || nome.trim().length > 180) throw new Error('Confira o nome na linha ' + (i+2) + '.');
        return {id:ids[i],nome:nome.trim(),vaga};
      });
      const result = await candidates().insert(data);
      if (result.error?.code === '23505') {
        const prior = checked(await candidates().select('id').in('id',ids));
        if (prior.length !== ids.length) checked(result);
      } else { checked(result); }
      imported = true;
    }
    await loadList(true);
  });
};
el('alterarEtapa').onclick = () => {
  const row = selected;
  let saved = false;
  openForm('Alterar etapa', '<label>Etapa da candidatura<select id="novaEtapa"></select></label>', async () => {
    const etapa = el('novaEtapa').value;
    if (!saved && etapa !== row.etapa) {
      const result = await candidates().update({etapa}).eq('vaga',row.vaga)
        .eq('id',row.id).eq('etapa',row.etapa).select('id').maybeSingle();
      if (!checked(result)) throw new Error('A ficha mudou. Cancele e atualize a página para conferir a etapa.');
      saved = true;
      el('novaEtapa').disabled = true;
    }
    await changeOpening();
  });
  el('novaEtapa').replaceChildren(...opcoesDeEtapa());
  el('novaEtapa').value = row.etapa;
};
el('registrar').onclick = () => {
  const row = selected, id = crypto.randomUUID();
  let saved = false;
  openForm('Registrar entrevista','<label>Observações da entrevista<textarea id="nota" maxlength="4000" required></textarea></label>',async () => {
    const observacao = el('nota').value.trim();
    if (!observacao) throw new Error('Preencha as observações.');
    if (!saved) { checked(await interviews().insert({id,candidate_id:row.id,observacao})); saved = true; }
    await showCandidate(row);
  });
};
el('anexar').onclick = () => {
  const row = selected;
  let saved = false;
  openForm('Anexar currículo','<label>Currículo em PDF, até 5 MB<input id="arquivo" type="file" accept="application/pdf" required></label>',async () => {
    if (!saved) {
      const file = el('arquivo').files[0];
      if (file.size > 5242880 || await file.slice(0,5).text() !== '%PDF-') throw new Error('Selecione um PDF de até 5 MB.');
      const reader = new FileReader();
      const pdf = await new Promise((resolve,reject) => {
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = () => reject(new Error('Falha ao ler o arquivo.'));
        reader.readAsDataURL(file);
      });
      checked(await resumes().insert({candidate_id:row.id,pdf})); saved = true;
    }
    await showCandidate(row);
  });
};
el('baixar').onclick = async () => {
  try {
    const row = selected;
    const data = checked(await resumes().select('pdf').eq('candidate_id',row.id).single());
    if (selected !== row) return;
    const bytes = Uint8Array.from(atob(data.pdf),c => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
    const link = document.createElement('a');
    link.href = url; link.download = 'curriculo.pdf'; link.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  } catch (error) { report(error); }
};
try {
  const session = await requireStaff({roles:['owner'],redirect:false});
  if (session) {
    initGuided(session);
    el('filtro').value = '';
    await loadOpenings();
    initWebRecruitment();
    el('area').hidden = false; el('status').textContent = '';
  } else { el('status').textContent = 'Acesso restrito ao proprietário. Entre pelo painel interno.'; }
} catch (error) { report(error); }
