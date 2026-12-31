const assert=require('node:assert/strict'),esbuild=require('esbuild');
const source=esbuild.buildSync({stdin:{contents:"export * from './web/Desk';export * from './web/desk-discovery';",resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',loader:{'.webp':'dataurl'}}).outputFiles[0].text;
const m={exports:{}};new Function('module','exports','require',source)(m,m.exports,require);const a=m.exports;
const actions=[...a.ubsActions,...a.healthFoundationActions,...a.healthRegistryActions,...a.acsFieldActions,...a.acsCareActions,...a.aceActions,...a.epiActions,...a.visaActions,a.healthReportAction];
const cases=[
 ['agendar consulta','ubs:reception'],['marcar consulta','ubs:reception'],['cadastrar cidadão','registry:people'],['cadastrar paciente','registry:people'],['registrar visita','acs:territory'],['fazer uma visita','acs:territory'],['relatórios indicadores','report:health'],['vacinas atrasadas','acs:search'],['buscar uma pessoa','registry:people'],['receber remédio','ubs:pharmacy_manage'],['entregar medicamento','ubs:pharmacy_dispense'],['dispensação de medicamentos','ubs:pharmacy_dispense']
];
for(const [phrase,id] of cases){assert.equal(a.searchActions(actions,phrase)[0]?.id,id,phrase)}
assert.equal(a.searchActions(a.deskActions(false,false),'cadastrar usuário').length,0);
assert.equal(a.searchActions(a.acsCareActions,'cadastrar paciente').some(x=>x.id==='registry:people'),false);
assert(a.suggestedActions(actions,'pedidos atrasados').length>0);
assert(a.suggestedActions(a.deskActions(false,false),'cadastrar usuário').every(x=>x.id==='profile'));
assert.equal(a.groupJourneys(actions).flatMap(g=>g.actions).length,actions.length);
assert.equal(new Set(a.groupJourneys(actions).flatMap(g=>g.actions.map(x=>x.id))).size,actions.length);
a.rememberAction('ficticio-a',actions,'ubs:reception','favorite');a.rememberAction('ficticio-a',actions,'acs:territory','recent');
assert.deepEqual(a.preferencesFor('ficticio-a',actions),{favorites:['ubs:reception'],recent:['acs:territory']});
assert.deepEqual(a.preferencesFor('ficticio-b',actions),{favorites:[],recent:[]});
assert.deepEqual(a.preferencesFor('ficticio-a',actions.filter(x=>x.id!=='ubs:reception')),{favorites:[],recent:['acs:territory']});
a.rememberAction('ficticio-b',actions.filter(x=>x.id!=='ubs:reception'),'ubs:reception','favorite');
assert.equal(a.preferencesFor('ficticio-b',actions).favorites.length,0);
const assignment={id:'g03:unit:example',journey:true,label:'Minha unidade',description:'Atribuição',keywords:'unidade',icon:'org'};a.rememberAction('ficticio-a',[assignment],assignment.id,'recent');assert.equal(a.preferencesFor('ficticio-a',[assignment]).recent.length,0);
console.log('PASS R04: 12 expressões cotidianas no topo, sugestões e grupos restritos, favoritos e recentes por ator apenas nesta sessão; nenhuma atribuição oculta revelada.');
