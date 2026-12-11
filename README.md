Bichinho-SOS  (AINDA EM DESENVOLVIMENTO !! ) é um aplicativo móvel desenvolvido em React Native com um backend em Node.js/Express, projetado para ser uma plataforma colaborativa onde os usuários podem registrar, visualizar e interagir com denúncias sobre animais em situações de risco, como abandono, maus-tratos ou que necessitem de resgate.

O objetivo é centralizar informações e engajar a comunidade na proteção dos animais.

✨ Principais Funcionalidades (Já implementadas)
- 
👤 Autenticação e Perfil de Usuário
Cadastro e Login: Sistema completo de autenticação para que os usuários possam criar e acessar suas contas de forma segura. O cadastro inclui campos como nome, e-mail, telefone e um nickname único.

Perfil Personalizável: Cada usuário possui uma tela de perfil onde pode visualizar suas informações, foto, e editar uma biografia.

Estatísticas do Usuário: O perfil exibe estatísticas de engajamento, como o número de denúncias criadas, o total de curtidas recebidas em suas publicações e a quantidade de comentários feitos.

Minhas Denúncias: A tela de perfil lista todas as denúncias criadas pelo usuário, com a opção de gerenciá-las (excluir).

📢 Sistema de Denúncias
Criação de Denúncias: Usuários podem criar novas denúncias fornecendo título, descrição detalhada, localização e uma foto do ocorrido.

Denúncia Anônima: Há a opção de registrar uma denúncia de forma anônima para proteger a identidade do denunciante.

Feed Principal: A tela inicial exibe um feed com todas as denúncias publicadas, ordenadas das mais recentes para as mais antigas.

Filtros e Busca: O feed pode ser filtrado para exibir "Todas as Denúncias" ou apenas as "Minhas Denúncias". Além disso, é possível filtrar por denúncias anônimas ou identificadas e buscar por palavras-chave no título ou na descrição.

❤️ Interação Social e Engajamento
Sistema de Curtidas: Usuários podem curtir as denúncias para demonstrar apoio e aumentar a visibilidade do caso.

Seção de Comentários Completa:

É possível adicionar comentários em cada denúncia.

O sistema suporta respostas a comentários (threads/aninhamento).

Usuários podem editar e excluir seus próprios comentários, dando total controle sobre suas interações.

Detalhes da Denúncia: Uma tela dedicada exibe todas as informações de uma denúncia, incluindo a imagem, descrição completa, e a seção de comentários.

📚 Base Educacional e Contatos
Guias por situação: Orientações gerais para abandono, suspeita de maus-tratos, fauna silvestre, filhotes em risco e acidentes.

Primeiros cuidados: Recomendações conservadoras de segurança, com aviso de que o conteúdo não substitui atendimento veterinário ou orientação das autoridades.

Busca regional: Permite informar cidade/estado ou autorizar o uso da localização atual para abrir buscas de clínicas, ONGs, resgate e serviços públicos em mapas. Os resultados externos não são verificados pelo app; a tela também oferece links para recursos oficiais do IBAMA.

A base fica em uma seção própria do menu lateral, separada da tela “Como Usar”.

🛠️ Arquitetura e Tecnologias
Frontend: Desenvolvido em React Native com Expo, garantindo uma experiência de usuário fluida e multiplataforma (iOS/Android).

### Identidade visual

A paleta compartilhada fica em `bichinhosos/src/theme/colors.js` e é usada pelas telas, componentes, navegação e estados das denúncias. O tema prioriza verde-floresta, fundos suaves e tons semânticos para urgência e erros.

Backend: Construído com Node.js e Express.js, fornecendo uma API RESTful para gerenciar dados de usuários, denúncias e interações.

### Endereço da API

No navegador, o app usa automaticamente o hostname da página; no Expo Go, usa o host informado pelo servidor Expo. Para builds ou ambientes em que esse host não esteja disponível, configure `EXPO_PUBLIC_API_URL`, por exemplo `EXPO_PUBLIC_API_URL=http://192.168.0.10:3000`.

Banco de Dados: Utiliza PostgreSQL para persistência e gerenciamento dos dados da aplicação.

Documentação da API: Especificação OpenAPI 3 disponível em `bichinhosos/src/server/openapi.json`. Com o backend ativo, a interface interativa Swagger UI fica em `/api-docs` e o JSON em `/api-docs.json`.

### Organização do backend

O backend segue uma estrutura de monólito modular. `src/server/index.js` configura a aplicação Express e registra os módulos; o domínio de denúncias está em `src/server/modules/reports/`, com rotas em `reports.routes.js` e regras auxiliares de validação, privacidade e preparação do schema em `reports.helpers.js`.

### Testes

Execute `npm test` na pasta `bichinhosos` para rodar os testes unitários das regras de denúncia e os testes de integração HTTP. A suíte também inclui um fluxo de integração com PostgreSQL; para habilitá-lo, defina `TEST_DATABASE_URL` para um banco dedicado cujo nome termine em `_test`. O teste aplica o schema e remove apenas os registros que criou. Sem essa variável, o fluxo PostgreSQL é ignorado.
