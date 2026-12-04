import {
  ArrowLeft,
  ArrowRight,
  BarChart2,
  BarChart3,
  History,
  Settings,
  Tag,
  Users,
  UserCog,
  Wallet,
  HandCoins,
  Target,
  Receipt,
  Building2,
  ShoppingCart,
  BadgePercent,
  ArrowLeftRight,
  Handshake,
  Briefcase,
  ClipboardCheck,
  PackageMinus,
  PackageOpen,
  PackagePlus,
  KeyRound,
  Camera,
  LogOut,
  Undo2,
  PackageCheck,
  Store,
  Image as ImageIcon,
  BookOpen,
  LayoutTemplate,
  Wheat,
  Banknote,
  FileCheck,
  Layers,
  Factory,
  GraduationCap,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { canAccessRoute } from '../config/access';
import { rotuloDoUsuario } from '../config/papeis';
import { vocabularioDoUsuario } from '../utils/vocabularioEstoque';
import { rotaDeLogin } from '../services/marca';
import './Mais.css';

const ITEMS = [
  { path: '/minha-maleta', label: 'Minha maleta', sub: 'Seu estoque, aceites e devoluções', icon: Briefcase },
  { path: '/transferencias', label: 'Transferências', sub: 'Mover estoque entre Central, maletas e consignados', icon: ArrowLeftRight },
  { path: '/consignacao', label: 'Consignação', sub: 'Peças com parceiros: convites, remessas e repasse', icon: Handshake },
  { path: '/acerto-estoque', label: 'Acerto de estoque', sub: 'Conferir contagem e fechar contas de cada local', icon: ClipboardCheck },
  { path: '/estoque-insumos', label: 'Estoque de insumos', sub: 'Saldo e entrada de embalagens e materiais', icon: PackagePlus },
  { path: '/indicadores-insumos', label: 'Indicadores de insumos', sub: 'Consumo, cobertura e reposição', icon: BarChart3 },
  { path: '/insumos', label: 'Insumos', sub: 'Cadastro de embalagens e materiais de uso interno', icon: PackageOpen },
  { path: '/fiscal', label: 'Fiscal', sub: 'NCM, origem e dados da empresa para a emissão de nota', icon: FileCheck },
  { path: '/grades', label: 'Grades de produtos', sub: 'Variações de tamanho, cor e outros, cada uma com SKU e estoque', icon: Layers },
  { path: '/producao', label: 'Produção', sub: 'Ordens de produção, fichas técnicas e consumo de insumos', icon: Factory },
  { path: '/consumo', label: 'Consumo de insumos', sub: 'Baixas avulsas, por venda, substituição e relatório', icon: PackageMinus },
  { path: '/produtos', label: 'Produtos', sub: 'Gerenciar catálogo', icon: Tag },
  { path: '/clientes', label: 'Clientes', sub: 'Base de clientes', icon: Users },
  { path: '/fornecedores', label: 'Fornecedores', sub: 'Cadastro e relacionamento de compras', icon: Building2 },
  { path: '/compras', label: 'Compras', sub: 'Entradas, custos e fornecedores', icon: ShoppingCart },
  { path: '/historico', label: 'Histórico', sub: 'Consultar vendas', icon: History },
  { path: '/caixa', label: 'Caixa', sub: 'Abrir e fechar o caixa, sangria e suprimento', icon: Banknote },
  { path: '/colheita', label: 'Colheita', sub: 'Fiado: quem deve, receber e cobrar pelo WhatsApp', icon: Wheat },
  { path: '/comissoes', label: 'Comissões', sub: 'Minhas comissões, equipe e repasses', icon: BadgePercent },
  { path: '/usuarios', label: 'Usuários', sub: 'Gerenciar equipe e acessos', icon: UserCog },
  { path: '/relatorios', label: 'Relatórios', sub: 'Análise de dados', icon: BarChart2 },
  { path: '/tutoriais', label: 'Tutoriais', sub: 'Passo a passo dos processos do sistema', icon: GraduationCap },
  { path: '/contas-pagar', label: 'Contas a Pagar', sub: 'Acompanhar compromissos', icon: Wallet },
  { path: '/contas-receber', label: 'Contas a Receber', sub: 'Acompanhar recebimentos', icon: HandCoins },
  { path: '/pedidos-loja', label: 'Pedidos da loja', sub: 'Pedidos pagos na loja online: combinar a entrega', icon: PackageCheck },
  { path: '/loja-online', label: 'Loja online', sub: 'Escolher as peças e os textos da loja', icon: Store },
  { path: '/loja-retratos', label: 'Retratos da Home', sub: 'Fotos da abertura da loja e autorização de uso de imagem', icon: ImageIcon },
  { path: '/loja-institucional', label: 'Institucional da loja', sub: 'História, serviços, atendimento, redes sociais e dados da empresa', icon: BookOpen },
  { path: '/loja-banners', label: 'Faixas da Home', sub: 'Faixas rotativas com promoções, recados e fotos', icon: LayoutTemplate },
  { path: '/pix-a-devolver', label: 'Pix a devolver', sub: 'Devolver Pix pago ao pagador', icon: Undo2 },
  { path: '/ponto-equilibrio', label: 'Ponto de Equilíbrio', sub: 'Analisar necessidade de faturamento', icon: Target },
  { path: '/despesas-fixas', label: 'Despesas Fixas', sub: 'Gerenciar custos recorrentes', icon: Receipt },
  { path: '/conta/perfil', label: 'Minha foto', sub: 'Foto de perfil da sua conta', icon: Camera },
  { path: '/conta/seguranca', label: 'Alterar senha', sub: 'Trocar a senha da sua conta', icon: KeyRound },
  { path: '/configuracoes', label: 'Configurações', sub: 'Preferências do sistema', icon: Settings },
];

export default function Mais() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const vocab = vocabularioDoUsuario(user);
  const items = ITEMS.filter(item => canAccessRoute(item.path, user)).map(item => {
    if (item.path === '/minha-maleta') return { ...item, label: vocab.minha };
    if (item.path === '/transferencias') return { ...item, sub: vocab.maisSubtitulo };
    return item;
  });

  function handleLogout() {
    const destino = rotaDeLogin(user);
    logout();
    navigate(destino, { replace: true });
  }

  return (
    <div className="page-content mais-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Mais</h1>
          <p className="page-subtitle">Acesso rápido às áreas de gestão</p>
        </div>
        <Link to="/" className="btn btn-ghost">
          <ArrowLeft size={16} />
          Voltar
        </Link>
      </div>

      <div className="mais-grid">
        {items.map(({ path, label, sub, icon: Icon }) => (
          <Link key={path} to={path} className="mais-card card card-padding">
            <span className="mais-card-icon"><Icon size={20} /></span>
            <span className="mais-card-content">
              <span className="mais-card-title">{label}</span>
              <span className="mais-card-sub">{sub}</span>
            </span>
            <ArrowRight size={17} className="mais-card-arrow" />
          </Link>
        ))}
      </div>

      {/* No celular o menu lateral não existe: é aqui que o usuário sai da conta. */}
      <div className="mais-conta card card-padding">
        <div className="mais-conta-info">
          <span className="mais-conta-nome">{user?.nome}</span>
          <span className="mais-conta-papel">{rotuloDoUsuario(user)}</span>
        </div>
        <button type="button" className="btn btn-ghost mais-conta-sair" onClick={handleLogout}>
          <LogOut size={16} />
          Sair
        </button>
      </div>
    </div>
  );
}
