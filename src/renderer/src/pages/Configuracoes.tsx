import { useState } from 'react'
import { Save, HardDriveDownload, RotateCcw, Trash2, Plus, ShieldCheck, FolderOpen, Info, FileJson } from 'lucide-react'
import { call } from '../api'
import { Card, PageHeader, Tabs, Field, ErrorNote, useToast, Badge, Modal, useNav } from '../ui'
import { useAsync, fmtDateTime, formatBR } from '../lib'
import { UFS } from '../../../shared/cnj'
import type { Profile } from '../../../shared/types'

type Tab = 'perfil' | 'alertas' | 'calendario' | 'integracoes' | 'ia' | 'backup' | 'sobre'

export function Configuracoes({ profile, onProfile, initialTab }: { profile: Profile; onProfile: (p: Profile) => void; initialTab?: string }) {
  const [tab, setTab] = useState<Tab>((initialTab as Tab) ?? 'perfil')
  return (
    <div className="page">
      <PageHeader title="Configurações" sub="Preferências deste computador. Nenhuma conta ou senha é necessária." />
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'perfil', label: 'Perfil' },
          { id: 'alertas', label: 'Alertas e inicialização' },
          { id: 'calendario', label: 'Calendário forense' },
          { id: 'integracoes', label: 'Integrações' },
          { id: 'ia', label: 'Assistente de IA' },
          { id: 'backup', label: 'Backup e dados' },
          { id: 'sobre', label: 'Privacidade e sobre' }
        ]}
      />
      {tab === 'perfil' && <Perfil profile={profile} onProfile={onProfile} />}
      {tab === 'alertas' && <Alertas />}
      {tab === 'calendario' && <Calendario />}
      {tab === 'integracoes' && <Integracoes />}
      {tab === 'ia' && <IA />}
      {tab === 'backup' && <Backup />}
      {tab === 'sobre' && <Sobre />}
    </div>
  )
}

function Perfil({ profile, onProfile }: { profile: Profile; onProfile: (p: Profile) => void }) {
  const toast = useToast()
  const [f, setF] = useState({ oab_numero: profile.oab_numero, oab_uf: profile.oab_uf, nome: profile.nome ?? '', escritorio: profile.escritorio ?? '', email: profile.email ?? '', cidade: profile.cidade ?? '' })
  const [err, setErr] = useState<string | null>(null)
  const save = async () => {
    try {
      onProfile(await call('profile.save', f))
      toast('Perfil salvo.', 'success')
      setErr(null)
    } catch (e: any) {
      setErr(e.message)
    }
  }
  return (
    <Card title="Perfil local" actions={<button className="btn btn-primary btn-sm" onClick={save}><Save size={14} /> Salvar</button>}>
      <div className="notice info small" style={{ marginBottom: 14 }}><Info size={15} /> A OAB identifica o perfil deste computador e é usada como parâmetro na consulta pública de publicações (DJEN). Ela não é senha e não autentica acesso a dados de terceiros.</div>
      <div className="form-grid">
        <Field label="Número da OAB" htmlFor="pf-oab"><input id="pf-oab" className="input" value={f.oab_numero} onChange={(e) => setF({ ...f, oab_numero: e.target.value })} /></Field>
        <Field label="UF da OAB" htmlFor="pf-uf"><select id="pf-uf" className="select" value={f.oab_uf} onChange={(e) => setF({ ...f, oab_uf: e.target.value })}>{UFS.map((u) => <option key={u}>{u}</option>)}</select></Field>
        <Field label="Nome do advogado(a)" htmlFor="pf-nome"><input id="pf-nome" className="input" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Field>
        <Field label="Escritório" htmlFor="pf-esc"><input id="pf-esc" className="input" value={f.escritorio} onChange={(e) => setF({ ...f, escritorio: e.target.value })} /></Field>
        <Field label="E-mail" htmlFor="pf-email"><input id="pf-email" className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Cidade (usada nos documentos)" htmlFor="pf-cid"><input id="pf-cid" className="input" value={f.cidade} onChange={(e) => setF({ ...f, cidade: e.target.value })} /></Field>
      </div>
      <ErrorNote error={err} />
    </Card>
  )
}

function Toggle({ k, label, hint, def }: { k: any; label: string; hint?: string; def: boolean }) {
  const toast = useToast()
  const { data, setData } = useAsync<boolean>(() => call('settings.get', k, def) as Promise<boolean>, [k])
  if (data === undefined) return null
  return (
    <label className="check" style={{ padding: '8px 0' }}>
      <input type="checkbox" checked={!!data} onChange={async (e) => { await call('settings.set', k, e.target.checked); setData(e.target.checked); toast('Preferência salva.') }} />
      <span><b>{label}</b>{hint && <div className="small muted">{hint}</div>}</span>
    </label>
  )
}

function Alertas() {
  const toast = useToast()
  const { data: notifs } = useAsync(async () => (await call('app.info')).testMode ? call('debug.notifications') : [], [])
  return (
    <Card title="Alertas, notificações e execução em segundo plano">
      <Toggle k="notificacoes.ativas" def={true} label="Mostrar notificações do Windows" hint="Prazos em D-5, D-3, D-1, no dia e após o vencimento; tarefas do dia/atrasadas; lembretes de compromissos." />
      <Toggle k="bandeja.fecharParaBandeja" def={true} label="Ao fechar a janela, manter o Juris Desktop ativo na bandeja" hint="Mantém a verificação de alertas a cada 5 minutos. Para encerrar, use Sair no ícone da bandeja." />
      <Toggle k="inicializacao.comWindows" def={false} label="Iniciar com o Windows (minimizado na bandeja)" />
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn" onClick={async () => { const r = await call('alerts.check'); toast(r.novos ? `${r.novos} novo(s) alerta(s) gerado(s).` : 'Verificação concluída: nenhum alerta novo.', 'info') }}>Verificar alertas agora</button>
      </div>
      <p className="small muted" style={{ marginTop: 10 }}>Alertas críticos permanecem destacados no topo da tela até você registrar ciência. O sistema reduz o risco de esquecimento, mas não elimina a necessidade de conferência nos sistemas dos tribunais.</p>
      {Array.isArray(notifs) && notifs.length > 0 && <p className="small muted">Notificações emitidas nesta sessão: {notifs.length}</p>}
    </Card>
  )
}

function Calendario() {
  const toast = useToast()
  const { data: cfg, reload: rcfg } = useAsync(() => call('settings.get', 'calendario', { incluirForense: true, justicaFederal: false, aplicarRecesso: true }) as Promise<any>, [])
  const { data: days, reload } = useAsync(() => call('calendar.days'), [])
  const { data: susp, reload: reloadS } = useAsync(() => call('calendar.suspensions'), [])
  const [d, setD] = useState({ data: '', nome: '', tipo: 'local', abrangencia: '', fonte: '' })
  const [s, setS] = useState({ data_inicio: '', data_fim: '', descricao: '', abrangencia: '', fonte: '' })
  const setCfg = async (k: string, v: boolean) => {
    await call('settings.set', 'calendario', { ...cfg, [k]: v })
    rcfg()
    toast('Preferência do calendário salva.')
  }
  return (
    <div className="grid g2">
      <Card title="Regras padrão do cálculo de prazos">
        {cfg && (
          <div className="stack">
            <label className="check"><input type="checkbox" checked={cfg.incluirForense} onChange={(e) => setCfg('incluirForense', e.target.checked)} /> Considerar Carnaval, Sexta-feira Santa e Corpus Christi como dias sem expediente</label>
            <label className="check"><input type="checkbox" checked={cfg.aplicarRecesso} onChange={(e) => setCfg('aplicarRecesso', e.target.checked)} /> Suspender prazos de 20/12 a 20/01 (CPC art. 220)</label>
            <label className="check"><input type="checkbox" checked={cfg.justicaFederal} onChange={(e) => setCfg('justicaFederal', e.target.checked)} /> Incluir feriados da Justiça Federal (Lei 5.010/66) por padrão</label>
            <p className="small muted">Feriados nacionais (inclusive 20/11) são sempre considerados. Quarta-feira de Cinzas é tratada como expediente reduzido (conta, mas não pode ser início nem vencimento).</p>
          </div>
        )}
      </Card>
      <Card title="Feriados locais e dias sem expediente">
        <div className="form-grid">
          <Field label="Data"><input type="date" className="input" value={d.data} onChange={(e) => setD({ ...d, data: e.target.value })} /></Field>
          <Field label="Tipo"><select className="select" value={d.tipo} onChange={(e) => setD({ ...d, tipo: e.target.value })}><option value="local">Sem expediente</option><option value="expediente_reduzido">Expediente reduzido</option></select></Field>
          <Field label="Descrição" full><input className="input" value={d.nome} onChange={(e) => setD({ ...d, nome: e.target.value })} placeholder="Ex.: Aniversário da cidade de São Paulo" /></Field>
          <Field label="Abrangência"><input className="input" value={d.abrangencia} onChange={(e) => setD({ ...d, abrangencia: e.target.value })} placeholder="Ex.: Comarca de São Paulo" /></Field>
          <Field label="Fonte"><input className="input" value={d.fonte} onChange={(e) => setD({ ...d, fonte: e.target.value })} placeholder="Ex.: Provimento CSM nº…" /></Field>
        </div>
        <div style={{ margin: '10px 0' }}><button className="btn btn-sm btn-primary" onClick={async () => { try { await call('calendar.addDay', d); setD({ data: '', nome: '', tipo: 'local', abrangencia: '', fonte: '' }); reload(); toast('Dia adicionado ao calendário.', 'success') } catch (e: any) { toast(e.message, 'error') } }}><Plus size={14} /> Adicionar</button></div>
        {(days ?? []).map((x) => (
          <div key={x.id} className="row small" style={{ padding: '4px 0', borderTop: '1px solid var(--border)' }}>
            <b>{formatBR(x.data)}</b><span style={{ flex: 1 }}>{x.nome} {x.tipo === 'expediente_reduzido' && <Badge color="amber">reduzido</Badge>} <span className="muted">{x.abrangencia ?? ''}</span></span>
            <button className="btn btn-sm btn-ghost" onClick={async () => { await call('calendar.deleteDay', x.id); reload() }} aria-label="Remover"><Trash2 size={13} /></button>
          </div>
        ))}
      </Card>
      <Card title="Suspensões de prazos (portarias, indisponibilidades)" className="span2">
        <div className="form-grid" style={{ gridTemplateColumns: 'repeat(5, minmax(0,1fr))' }}>
          <Field label="Início"><input type="date" className="input" value={s.data_inicio} onChange={(e) => setS({ ...s, data_inicio: e.target.value })} /></Field>
          <Field label="Fim"><input type="date" className="input" value={s.data_fim} onChange={(e) => setS({ ...s, data_fim: e.target.value })} /></Field>
          <Field label="Descrição"><input className="input" value={s.descricao} onChange={(e) => setS({ ...s, descricao: e.target.value })} placeholder="Portaria nº…" /></Field>
          <Field label="Abrangência"><input className="input" value={s.abrangencia} onChange={(e) => setS({ ...s, abrangencia: e.target.value })} placeholder="Tribunal/comarca" /></Field>
          <Field label="Fonte"><input className="input" value={s.fonte} onChange={(e) => setS({ ...s, fonte: e.target.value })} /></Field>
        </div>
        <div style={{ margin: '10px 0' }}><button className="btn btn-sm btn-primary" onClick={async () => { try { await call('calendar.addSuspension', s); setS({ data_inicio: '', data_fim: '', descricao: '', abrangencia: '', fonte: '' }); reloadS(); toast('Suspensão cadastrada.', 'success') } catch (e: any) { toast(e.message, 'error') } }}><Plus size={14} /> Adicionar suspensão</button></div>
        {(susp ?? []).map((x) => (
          <div key={x.id} className="row small" style={{ padding: '4px 0', borderTop: '1px solid var(--border)' }}>
            <b>{formatBR(x.data_inicio)} a {formatBR(x.data_fim)}</b><span style={{ flex: 1 }}>{x.descricao} <span className="muted">{x.abrangencia ?? ''} {x.fonte ?? ''}</span></span>
            <button className="btn btn-sm btn-ghost" onClick={async () => { await call('calendar.deleteSuspension', x.id); reloadS() }} aria-label="Remover"><Trash2 size={13} /></button>
          </div>
        ))}
        <p className="small muted" style={{ marginTop: 8 }}>Atenção: o cadastro vale para todos os cálculos deste computador. Cadastre apenas suspensões que se apliquem aos seus processos.</p>
      </Card>
    </div>
  )
}

function Integracoes() {
  const toast = useToast()
  const { data: st, reload } = useAsync(() => call('integrations.status'), [])
  const [aceite, setAceite] = useState(false)
  const [key, setKey] = useState('')
  if (!st) return null
  return (
    <div className="grid g2">
      <Card title={<span className="row">API Pública DataJud (CNJ) {st.datajud.ativo ? <Badge color="green">ativa</Badge> : <Badge>desativada</Badge>}</span>}>
        <div className="stack">
          <p className="small">Consulta metadados e movimentações por número CNJ. Não permite busca por OAB, não retorna processos sigilosos e tem defasagem em relação ao tribunal.</p>
          <div className="notice warn small"><Info size={16} /><span>{st.datajud.termos}</span></div>
          {!st.datajud.ativo ? (
            <>
              <label className="check small"><input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} /> Declaro que usarei a consulta para fins legais e não comerciais, conforme os termos acima, citando “CNJ / DataJud” como fonte.</label>
              <button className="btn btn-primary" disabled={!aceite} onClick={async () => { await call('datajud.setAtivo', true, true); toast('Consulta ao DataJud ativada.', 'success'); reload() }}>Ativar consulta ao DataJud</button>
            </>
          ) : (
            <>
              <p className="small muted">Termos aceitos em {fmtDateTime(st.datajud.termosAceitosEm)}.</p>
              <button className="btn" onClick={async () => { await call('datajud.setAtivo', false, false); toast('Consulta ao DataJud desativada.'); reload() }}>Desativar</button>
            </>
          )}
          <hr className="sep" />
          <Field label="Chave da API" hint={<>{st.datajud.chavePadrao ? 'Usando a chave pública divulgada pelo CNJ. ' : 'Usando chave personalizada. '}Se o CNJ trocar a chave (erro 401), copie a nova em <button className="link" onClick={() => call('app.openExternal', st.datajud.fonteChave)}>datajud-wiki.cnj.jus.br</button>.</>}>
            <div className="row">
              <input className="input mono" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Deixe vazio para usar a chave pública padrão" />
              <button className="btn" onClick={async () => { await call('settings.set', 'datajud.apiKey', key.trim()); toast('Chave salva.'); setKey(''); reload() }}>Salvar</button>
            </div>
          </Field>
        </div>
      </Card>
      <Card title="Outras fontes">
        <div className="stack small">
          <div><b>DJEN — Diário de Justiça Eletrônico Nacional</b> <Badge color="green">ativa</Badge><div className="muted">Consulta pública de comunicações pela OAB do perfil (tela Publicações). Limite de 20 consultas por minuto. Cobertura parcial; citações/intimações pelo Domicílio Judicial Eletrônico não aparecem.</div></div>
          <div><b>Banco Central — SGS</b> <Badge color="green">ativa</Badge><div className="muted">Índices IPCA, IPCA-15, INPC, IGP-M, IPCA-E e Selic para a calculadora (licença ODbL, fonte citada na memória de cálculo).</div></div>
          <div><b>BrasilAPI — CNPJ</b> <Badge color="green">ativa</Badge><div className="muted">Preenchimento de razão social e endereço no cadastro de clientes PJ, sob demanda.</div></div>
          <div><b>Google Agenda</b> <Badge>não configurada</Badge><div className="muted">Requer credencial OAuth própria e verificação do aplicativo pelo Google. Use a exportação .ics da Agenda enquanto isso.</div></div>
          <div><b>Consulta processual por OAB em todos os tribunais</b> <Badge color="red">indisponível</Badge><div className="muted">Não há fonte pública que garanta essa cobertura. Use Publicações (DJEN), cadastro manual por número CNJ e importação de planilha. Conectores de fornecedores licenciados podem ser adicionados em versões futuras.</div></div>
        </div>
      </Card>
    </div>
  )
}

function IA() {
  const toast = useToast()
  const { data: providers } = useAsync(() => call('ai.providers'), [])
  const { data: st, reload } = useAsync(() => call('integrations.status'), [])
  const { data: modelo } = useAsync(() => call('settings.get', 'ia.modelo', null) as Promise<string | null>, [])
  const { data: consent } = useAsync(() => call('settings.get', 'ia.consentimento', false) as Promise<boolean>, [])
  const [f, setF] = useState<{ provedor: string; modelo: string; apiKey: string; consentimento: boolean } | null>(null)
  if (!st || !providers || modelo === undefined || consent === undefined) return null
  const v = f ?? { provedor: st.ia.provedor, modelo: modelo ?? '', apiKey: '', consentimento: consent }
  const prov = providers.find((p) => p.id === v.provedor)
  const save = async () => {
    try {
      await call('ai.configure', { provedor: v.provedor as any, modelo: v.modelo || null as any, apiKey: v.apiKey ? v.apiKey : undefined, consentimento: v.consentimento })
      toast('Configuração de IA salva.', 'success')
      setF(null)
      reload()
    } catch (e: any) {
      toast(e.message, 'error')
    }
  }
  return (
    <Card title="Assistente de IA (opcional)" actions={<button className="btn btn-primary btn-sm" onClick={save}><Save size={14} /> Salvar</button>}>
      <div className="stack">
        <div className="notice info small"><Info size={15} /> O Juris Desktop funciona sem IA. Para usar o assistente, informe sua própria chave de API; a cobrança é feita pelo provedor diretamente na sua conta. A chave é cifrada com o cofre do Windows (DPAPI){st.ia.cofre ? '' : ' — indisponível neste computador'}.</div>
        <div className="form-grid">
          <Field label="Provedor">
            <select className="select" value={v.provedor} onChange={(e) => setF({ ...v, provedor: e.target.value, modelo: '' })}>
              <option value="nenhum">Nenhum (IA desativada)</option>
              {providers.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          </Field>
          {prov && (
            <Field label="Modelo">
              <select className="select" value={v.modelo || prov.modeloPadrao} onChange={(e) => setF({ ...v, modelo: e.target.value })}>
                {prov.modelos.map((m) => <option key={m} value={m}>{m}{m === prov.modeloPadrao ? ' (padrão)' : ''}</option>)}
              </select>
            </Field>
          )}
          {prov && (
            <Field label="Chave de API" full hint={st.ia.chave ? 'Uma chave já está salva. Preencha apenas para substituir.' : prov.observacao}>
              <input className="input mono" type="password" autoComplete="off" value={v.apiKey} onChange={(e) => setF({ ...v, apiKey: e.target.value })} placeholder={st.ia.chave ? '••••••••••••' : 'Cole sua chave'} />
            </Field>
          )}
        </div>
        {prov && (
          <label className="check small">
            <input type="checkbox" checked={v.consentimento} onChange={(e) => setF({ ...v, consentimento: e.target.checked })} />
            Autorizo o envio, ao provedor escolhido, apenas do texto que eu digitar ou colar na tela do assistente. Estou ciente de que devo avaliar o sigilo profissional e a LGPD antes de enviar dados de clientes.
          </label>
        )}
        {st.ia.chave && <button className="btn btn-danger btn-sm" style={{ alignSelf: 'flex-start' }} onClick={async () => { await call('ai.configure', { provedor: 'nenhum', apiKey: null, consentimento: false }); toast('Chave removida e IA desativada.'); setF(null); reload() }}>Remover chave e desativar</button>}
      </div>
    </Card>
  )
}

function Backup() {
  const toast = useToast()
  const { refresh } = useNav()
  const { data: list, reload } = useAsync(() => call('backup.list'), [])
  const { data: dash } = useAsync(() => call('dashboard.get'), [])
  const [restore, setRestore] = useState<any>(null)
  const criar = async () => {
    try {
      const r = await call('backup.create')
      if (r) toast(`Backup criado e verificado: ${r.arquivo}`, 'success')
      reload()
    } catch (e: any) {
      toast(e.message, 'error')
    }
  }
  const escolher = async (file?: string) => {
    try {
      const r = file ? { arquivo: file, ...(await inspectPath(file)) } : await call('backup.inspect')
      if (r) setRestore(r)
    } catch (e: any) {
      toast(e.message, 'error')
    }
  }
  const inspectPath = async (file: string) => (await call('backup.inspect', file)) ?? {}
  return (
    <div className="grid g2">
      <Card title="Backup manual">
        <div className="stack">
          <p className="small">Gera um arquivo único <b>.jdbackup</b> com todo o banco local (clientes, processos, prazos, agenda, documentos e configurações). A integridade da cópia é verificada antes de concluir.</p>
          <p className="small muted">Último backup: {dash?.ultimoBackup ? fmtDateTime(dash.ultimoBackup) : 'nenhum'}</p>
          <div className="row wrap">
            <button className="btn btn-primary" onClick={criar}><HardDriveDownload size={15} /> Fazer backup agora…</button>
            <button className="btn" onClick={() => escolher()}><RotateCcw size={15} /> Restaurar de arquivo…</button>
            <button className="btn" onClick={async () => { try { const r = await call('data.exportJson'); if (r) toast(`Dados exportados: ${r.arquivo}`, 'success') } catch (e: any) { toast(e.message, 'error') } }}><FileJson size={15} /> Exportar dados (JSON)</button>
          </div>
          <Toggle k="backup.automatico" def={true} label="Backup automático diário" hint="Mantém os 7 últimos na pasta de dados do aplicativo." />
          <div className="notice info small"><Info size={15} /> Guarde cópias fora deste computador (pendrive, nuvem própria). O backup contém dados sigilosos: proteja o arquivo.</div>
        </div>
      </Card>
      <Card title="Backups automáticos neste computador" actions={<button className="btn btn-sm" onClick={async () => { try { await call('backup.auto'); toast('Backup automático criado.', 'success'); reload() } catch (e: any) { toast(e.message, 'error') } }}>Gerar agora</button>} flush>
        {!list?.length ? <p className="muted small" style={{ padding: 16 }}>Nenhum backup automático ainda.</p> : (
          <table className="table"><tbody>
            {list.map((b) => <tr key={b.arquivo}><td className="small">{b.nome}<div className="cell-sub">{fmtDateTime(b.data)} · {(b.tamanho / 1024).toFixed(0)} KB</div></td><td><button className="btn btn-sm" onClick={() => escolher(b.arquivo)}>Restaurar</button></td></tr>)}
          </tbody></table>
        )}
      </Card>
      {restore && (
        <Modal title="Restaurar backup" onClose={() => setRestore(null)} footer={<>
          <button className="btn" onClick={() => setRestore(null)}>Cancelar</button>
          <button className="btn btn-danger" disabled={!restore.ok} onClick={async () => {
            try {
              const r = await call('backup.restore', restore.arquivo)
              toast(`Backup restaurado. Cópia do estado anterior: ${r.copiaDeSeguranca}`, 'success')
              setRestore(null)
              refresh()
              setTimeout(() => window.location.reload(), 600)
            } catch (e: any) {
              toast(e.message, 'error')
            }
          }}>Substituir dados atuais</button>
        </>}>
          <p className="small mono">{restore.arquivo}</p>
          {restore.ok ? (
            <>
              <div className="notice success small"><ShieldCheck size={15} /> Arquivo íntegro: {restore.clientes} cliente(s), {restore.processos} processo(s), {restore.prazos} prazo(s), {restore.documentos} documento(s).</div>
              <div className="notice danger small">Os dados atuais serão substituídos. Uma cópia de segurança do estado atual será guardada automaticamente antes da restauração.</div>
            </>
          ) : <div className="notice danger">Backup inválido: {restore.motivo}</div>}
        </Modal>
      )}
    </div>
  )
}

function Sobre() {
  const toast = useToast()
  const { data: info } = useAsync(() => call('app.info'), [])
  if (!info) return null
  return (
    <div className="grid g2">
      <Card title="Privacidade e segurança">
        <ul className="small" style={{ paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6, margin: 0 }}>
          <li>Os dados ficam somente neste computador, na pasta do perfil do Windows. Não há servidor do Juris Desktop nem telemetria.</li>
          <li>Conexões externas só ocorrem quando você aciona ou ativa: DataJud (se ativado), DJEN (consulta manual ou monitoramento diário, se ativado), Banco Central, BrasilAPI e o provedor de IA (se configurado).</li>
          <li>Chaves de API são cifradas pelo cofre do Windows (DPAPI). Os logs mascaram CPF, CNPJ, e-mails, telefones e números de processo.</li>
          <li>O banco não é criptografado em disco; recomenda-se usar BitLocker e uma conta do Windows com senha.</li>
          <li>Todas as alterações importantes ficam no Registro de alterações (Auditoria).</li>
        </ul>
      </Card>
      <Card title="Sobre esta instalação">
        <dl className="kv">
          <dt>Versão</dt><dd>{info.version}</dd>
          <dt>Electron</dt><dd>{info.electron}</dd>
          <dt>SQLite</dt><dd>{info.sqlite}</dd>
          <dt>Pasta de dados</dt><dd className="small mono">{info.dataDir}</dd>
          <dt>Cofre de credenciais</dt><dd>{info.safeStorage ? 'disponível' : 'indisponível'}</dd>
        </dl>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn btn-sm" onClick={() => call('app.openDataDir')}><FolderOpen size={14} /> Abrir pasta de dados</button>
          <button className="btn btn-sm" onClick={async () => { const r = await call('app.integrity'); toast(r.resultado === 'ok' ? 'Banco íntegro (integrity_check = ok).' : `Problemas: ${r.resultado}`, r.resultado === 'ok' ? 'success' : 'error') }}><ShieldCheck size={14} /> Verificar integridade</button>
        </div>
        <p className="small muted" style={{ marginTop: 12 }}>Juris Desktop é um software independente, sem vínculo com outras plataformas jurídicas. Fontes de dados públicos: CNJ / DataJud, DJEN (CNJ), Banco Central do Brasil (SGS) e BrasilAPI.</p>
      </Card>
    </div>
  )
}
