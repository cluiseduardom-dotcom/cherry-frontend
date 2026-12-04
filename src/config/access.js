export const HOME_ROUTE_BY_ROLE = {
  admin: '/',
  vendedor: '/venda',
  estoquista: '/estoque',
  faturista: '/mais',
};

export function homeRouteForRole(role) {
  return HOME_ROUTE_BY_ROLE[role] ?? '/login';
}

export const ALLOWED_ROLES_BY_PATH = {
  '/': ['admin'],
  '/dashboard/calculos': ['admin'],
  '/venda': ['admin', 'vendedor'],
  '/estoque': ['admin', 'estoquista'],
  '/transferencias': ['admin', 'estoquista'],
  // Consignação entre empresas (convite, aceite e remessas): contrato entre empresas, só admin. O backend decide de novo.
  '/consignacao': ['admin'],
  // Fiscal (preparo, só cadastro): admin vê tudo; estoquista só o NCM/origem dos produtos. Só com a funcionalidade `fiscal_cadastro`.
  '/fiscal': ['admin', 'estoquista'],
  // Grades de produtos (variações): admin cria; estoquista consulta. Só com a funcionalidade `grade`; o backend decide de novo.
  '/grades': ['admin', 'estoquista'],
  // Produção (PCP): admin e estoquista, só com a funcionalidade `pcp`. O backend decide de novo.
  '/producao': ['admin', 'estoquista'],
  '/acerto-estoque': ['admin', 'estoquista'],
  '/consumo': ['admin', 'estoquista'],
  '/insumos': ['admin', 'estoquista'],
  '/estoque-insumos': ['admin', 'estoquista'],
  '/indicadores-insumos': ['admin', 'estoquista'],
  '/minha-maleta': ['vendedor'],
  '/produtos': ['admin', 'vendedor', 'estoquista'],
  '/produtos/:id/precos': ['admin'],
  '/clientes': ['admin', 'vendedor'],
  '/fornecedores': ['admin', 'estoquista'],
  '/compras': ['admin', 'estoquista'],
  '/compras/:id': ['admin', 'estoquista'],
  '/compras/cotacoes': ['admin', 'estoquista'],
  '/compras/cotacoes/:id': ['admin', 'estoquista'],
  '/compras/pedidos': ['admin', 'estoquista'],
  '/compras/pedidos/:id': ['admin', 'estoquista'],
  '/compras/recebimentos': ['admin', 'estoquista'],
  '/compras/recebimentos/:id': ['admin', 'estoquista'],
  '/historico': ['admin', 'vendedor'],
  // Pedidos da loja online (contato da cliente): só quem fala com ela. O backend decide de novo.
  '/pedidos-loja': ['admin', 'vendedor'],
  // Escolha das peças e textos da loja online: só admin (o backend exige admin em GET /loja-produtos e PUT /produtos/:id/loja).
  '/loja-online': ['admin'],
  '/loja-retratos': ['admin'],
  '/loja-institucional': ['admin'],
  '/loja-banners': ['admin'],
  '/comissoes': ['admin', 'vendedor'],
  // Colheita (fiado): admin e vendedor, só com a funcionalidade `fiado`. O backend decide de novo (e só o admin estorna).
  '/colheita': ['admin', 'vendedor'],
  '/colheita/:id': ['admin', 'vendedor'],
  '/usuarios': ['admin'],
  // Caixa do PDV: admin ou cargo com `operar_caixa`/`gerir_caixas` (REQUIRED_CAPABILITIES_BY_PATH), só com a funcionalidade `caixa`.
  '/caixa': ['admin'],
  '/mais': ['admin', 'vendedor', 'estoquista', 'faturista'],
  '/conta/seguranca': ['admin', 'vendedor', 'estoquista', 'faturista'],
  '/conta/perfil': ['admin', 'vendedor', 'estoquista', 'faturista'],
  '/avisos': ['admin', 'vendedor', 'estoquista', 'faturista'],
  // Tutoriais: texto estático, sem API; todos os papéis.
  '/tutoriais': ['admin', 'vendedor', 'estoquista', 'faturista'],
  '/tutoriais/:id': ['admin', 'vendedor', 'estoquista', 'faturista'],
  '/relatorios': ['admin'],
  '/bancos': ['admin'],
  '/pix-a-devolver': ['admin'],
  '/contas-pagar': ['admin'],
  '/contas-receber': ['admin'],
  '/ponto-equilibrio': ['admin'],
  '/despesas-fixas': ['admin'],
  '/configuracoes': ['admin'],
  '/configuracoes/categorias': ['admin'],
  '/configuracoes/sku': ['admin'],
  '/configuracoes/empresa': ['admin'],
};

// Funcionalidades vendidas por plano (ou ligadas avulso pela GiroNex). Rota sem entrada aqui é do núcleo.
// Só esconde e explica: o bloqueio de verdade é do backend (403 "Funcionalidade não incluída no seu plano").
// Pix a devolver NÃO está aqui: é do núcleo (financeiro), não de Comissões.
export const FUNCIONALIDADE_POR_ROTA = {
  '/bancos': 'bancos',
  '/ponto-equilibrio': 'analise_financeira',
  '/despesas-fixas': 'analise_financeira',
  '/comissoes': 'comissoes',
  '/transferencias': 'maletas',
  '/consignacao': 'consignacao',
  '/fiscal': 'fiscal_cadastro',
  '/compras/cotacoes': 'compras_avancado',
  '/compras/cotacoes/:id': 'compras_avancado',
  '/compras/pedidos': 'compras_avancado',
  '/compras/pedidos/:id': 'compras_avancado',
  '/grades': 'grade',
  '/producao': 'pcp',
  '/acerto-estoque': 'maletas',
  '/minha-maleta': 'maletas',
  '/pedidos-loja': 'loja_online',
  '/loja-online': 'loja_online',
  '/loja-retratos': 'loja_online',
  '/loja-institucional': 'loja_online',
  '/loja-banners': 'loja_online',
  '/colheita': 'fiado',
  '/colheita/:id': 'fiado',
  '/caixa': 'caixa',
};

export const MENSAGEM_SEM_FUNCIONALIDADE = 'Funcionalidade não incluída no seu plano. Fale com a GiroNex.';

// A empresa tem a funcionalidade? Lista ausente (sessão antiga ou backend anterior) = não se sabe: não esconde,
// o backend responde 403 se for o caso. Admin NÃO ultrapassa o plano.
export function temFuncionalidade(user, codigo) {
  if (!codigo) return true;
  const lista = user && typeof user === 'object' ? user.funcionalidades : undefined;
  return Array.isArray(lista) ? lista.includes(codigo) : true;
}

export function rotaForaDoPlano(path, user) {
  return !temFuncionalidade(user, FUNCIONALIDADE_POR_ROTA[path]);
}

// Dashboard (e a tela de fórmulas): quem tem `ver_dashboard` (Analistas e acima) ou `ver_custos`. A margem só vem do
// backend para `ver_custos`; o Dashboard não a exibe.
export const REQUIRED_CAPABILITIES_BY_PATH = {
  '/': ['ver_dashboard', 'ver_custos'],
  '/dashboard/calculos': ['ver_dashboard', 'ver_custos'],
  // Leitura dos indicadores de insumos: também para Gerente, Analista etc. (o resto de Consumo segue admin/estoquista).
  '/indicadores-insumos': ['ver_dashboard', 'ver_custos'],
  '/pix-a-devolver': ['gerir_financeiro'],
  '/cancelamentos': ['ver_cancelamentos'],
  '/configuracoes/cargos': ['gerir_cargos', 'conceder_admin'],
  '/usuarios': ['gerir_usuarios'],
  '/caixa': ['operar_caixa', 'gerir_caixas'],
};

export function podeComCapacidade(userOrCapacidades, capacidadeOuCapacidades) {
  if (!userOrCapacidades || !capacidadeOuCapacidades) return false;

  let caps = [];
  let role = null;

  if (Array.isArray(userOrCapacidades)) {
    caps = userOrCapacidades;
  } else if (typeof userOrCapacidades === 'object') {
    caps = Array.isArray(userOrCapacidades.capacidades) ? userOrCapacidades.capacidades : [];
    role = userOrCapacidades.role || userOrCapacidades.perfil;
  } else if (typeof userOrCapacidades === 'string') {
    role = userOrCapacidades;
  }

  // Admin ou portador da capacidade 'administrador' tem todas as capacidades
  if (role === 'admin' || caps.includes('administrador')) {
    return true;
  }

  const requeridas = Array.isArray(capacidadeOuCapacidades)
    ? capacidadeOuCapacidades
    : [capacidadeOuCapacidades];

  return requeridas.some(cap => caps.includes(cap));
}

export function canAccessRoute(path, userOrRole) {
  if (!path || !userOrRole) return false;

  let role = null;
  let user = null;

  if (typeof userOrRole === 'object') {
    user = userOrRole;
    role = user.role || user.perfil;
  } else if (typeof userOrRole === 'string') {
    role = userOrRole;
  }

  const allowedRoles = ALLOWED_ROLES_BY_PATH[path];
  const requiredCaps = REQUIRED_CAPABILITIES_BY_PATH[path];

  // Fora do plano: nem admin entra (a barreira é do plano, não do papel).
  if (user && rotaForaDoPlano(path, user)) {
    return false;
  }

  // Rota não registrada em nenhuma das tabelas -> fail-closed
  if (!allowedRoles && !requiredCaps) {
    return false;
  }

  // Admin efetivo tem acesso a todas as rotas conhecidas
  if (role === 'admin' || (user && podeComCapacidade(user, 'administrador'))) {
    return true;
  }

  // Checagem tradicional por papel
  if (allowedRoles && role && allowedRoles.includes(role)) {
    return true;
  }

  // Checagem por capacidade da rota
  if (user && requiredCaps) {
    return podeComCapacidade(user, requiredCaps);
  }

  return false;
}

export const FIELDS = {
  CUSTO: 'custo',
};

const ALLOWED_ROLES_BY_FIELD = {
  [FIELDS.CUSTO]: ['admin'],
};

export const REQUIRED_CAPABILITIES_BY_FIELD = {
  [FIELDS.CUSTO]: ['ver_custos'],
};

export function podeVerCampo(userOrRole, field) {
  if (!userOrRole || !field) return false;

  const allowedRoles = ALLOWED_ROLES_BY_FIELD[field];
  const requiredCaps = REQUIRED_CAPABILITIES_BY_FIELD[field];

  if (!allowedRoles && !requiredCaps) {
    return false;
  }

  let role = null;
  let user = null;

  if (typeof userOrRole === 'object') {
    user = userOrRole;
    role = user.role || user.perfil;
  } else if (typeof userOrRole === 'string') {
    role = userOrRole;
  }

  if (role === 'admin' || (user && podeComCapacidade(user, 'administrador'))) {
    return true;
  }

  if (allowedRoles && role && allowedRoles.includes(role)) {
    return true;
  }

  if (user && requiredCaps && podeComCapacidade(user, requiredCaps)) {
    return true;
  }

  return false;
}

export const ACTIONS = {
  GERENCIAR_ESTOQUE: 'gerenciar_estoque',
  MOVIMENTAR_ESTOQUE: 'movimentar_estoque',
  CANCELAR_VENDA: 'cancelar_venda',
  GERENCIAR_PRECOS: 'gerenciar_precos',
  CATEGORIZAR_PRODUTO: 'categorizar_produto',
};

const ALLOWED_ROLES_BY_ACTION = {
  [ACTIONS.GERENCIAR_ESTOQUE]: ['admin'],
  [ACTIONS.MOVIMENTAR_ESTOQUE]: ['admin', 'estoquista'],
  [ACTIONS.CANCELAR_VENDA]: ['admin'],
  [ACTIONS.GERENCIAR_PRECOS]: ['admin'],
  [ACTIONS.CATEGORIZAR_PRODUTO]: ['admin', 'estoquista'],
};

export const REQUIRED_CAPABILITIES_BY_ACTION = {
  [ACTIONS.CANCELAR_VENDA]: ['cancelar_venda'],
};

export function podeExecutarAcao(userOrRole, action) {
  if (!userOrRole || !action) return false;

  const allowedRoles = ALLOWED_ROLES_BY_ACTION[action];
  const requiredCaps = REQUIRED_CAPABILITIES_BY_ACTION[action];

  if (!allowedRoles && !requiredCaps) {
    return false;
  }

  let role = null;
  let user = null;

  if (typeof userOrRole === 'object') {
    user = userOrRole;
    role = user.role || user.perfil;
  } else if (typeof userOrRole === 'string') {
    role = userOrRole;
  }

  if (role === 'admin' || (user && podeComCapacidade(user, 'administrador'))) {
    return true;
  }

  if (allowedRoles && role && allowedRoles.includes(role)) {
    return true;
  }

  if (user && requiredCaps && podeComCapacidade(user, requiredCaps)) {
    return true;
  }

  return false;
}
