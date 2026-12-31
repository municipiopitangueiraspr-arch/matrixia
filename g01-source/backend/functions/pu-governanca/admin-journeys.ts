// Built-in administrative journeys are application capabilities, not assignable
// G03 offers. All reads and writes reuse the existing pu-governanca contracts.
export const ADMIN_JOURNEYS = [
  {id:"create-user", group:"users", label:"Cadastrar usuário", description:"Criar conta, definir papel, lotação e senha provisória.", keywords:"novo usuário conta servidor login senha criar cadastrar"},
  {id:"recover-user", group:"users", label:"Retomar cadastro interrompido", description:"Conferir a reserva administrativa e continuar o cadastro.", keywords:"recuperar conta cadastro incompleto pendência"},
  {id:"edit-user", group:"users", label:"Editar cadastro de usuário", description:"Localizar o servidor e revisar os dados de sua ficha.", keywords:"editar nome perfil dados cadastro servidor usuário"},
  {id:"reset-password", group:"users", label:"Redefinir senha provisória", description:"Localizar a conta e gerar uma nova senha sem e-mail.", keywords:"senha provisória redefinir recuperar credencial usuário"},
  {id:"account-status", group:"users", label:"Desativar ou reativar usuário", description:"Revisar a situação e os vínculos antes de confirmar a mudança.", keywords:"ativar bloquear inativar desativar reativar conta servidor"},
  {id:"assign-role", group:"users", label:"Atribuir papel e vínculo", description:"Selecionar servidor e incluir uma responsabilidade institucional.", keywords:"atribuir papel vínculo lotação secretário administrador servidor"},
  {id:"transfer-user", group:"users", label:"Transferir servidor", description:"Selecionar o vínculo de origem e revisar o destino.", keywords:"transferir lotação mudança secretaria unidade servidor"},
  {id:"remove-link", group:"users", label:"Retirar vínculo", description:"Revisar o vínculo selecionado e registrar o motivo.", keywords:"retirar revogar remover vínculo lotação"},
  {id:"origin-review", group:"users", label:"Conferir origem funcional", description:"Definir a origem quando existir vínculo funcional comprovado.", keywords:"origem funcional lotação conferência vínculo"},
  {id:"account-history", group:"users", label:"Consultar histórico do servidor", description:"Ver alterações administrativas sem modificar os registros.", keywords:"histórico auditoria usuário servidor"},
  {id:"create-section", group:"org", label:"Cadastrar secretaria", description:"Informar nome e sigla da nova secretaria.", keywords:"criar cadastrar nova secretaria"},
  {id:"create-department", group:"org", label:"Cadastrar departamento", description:"Escolher a secretaria responsável e informar nome e sigla.", keywords:"criar cadastrar novo departamento setor"},
  {id:"create-unit", group:"org", label:"Cadastrar unidade", description:"Escolher secretaria e, se necessário, departamento.", keywords:"criar cadastrar nova unidade estabelecimento"},
  {id:"edit-structure", group:"org", label:"Editar estrutura municipal", description:"Selecionar a secretaria, departamento ou unidade e editar nome e sigla.", keywords:"editar alterar secretaria departamento unidade sigla estrutura"},
  {id:"structure-status", group:"org", label:"Desativar ou reativar estrutura", description:"Revisar dependências da estrutura selecionada.", keywords:"ativar desativar reativar secretaria departamento unidade estrutura"},
  {id:"structure-history", group:"org", label:"Consultar histórico da estrutura", description:"Consultar alterações do cadastro institucional.", keywords:"histórico auditoria secretaria departamento unidade"},
  {id:"structure-members", group:"org", label:"Consultar servidores vinculados", description:"Ver os servidores lotados na estrutura selecionada.", keywords:"servidores vínculos lotação unidade departamento secretaria"},
  {id:"import-map", group:"map", label:"Importar mapa DXF", description:"Conferir o arquivo e importar uma versão preservando o original.", keywords:"importar dxf mapa território cartografia"},
  {id:"share-map", group:"map", label:"Compartilhar ou retirar camada", description:"Selecionar camada e secretaria, conferir e confirmar.", keywords:"compartilhar retirar camada mapa secretaria"},
] as const;
