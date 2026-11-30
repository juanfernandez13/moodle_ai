/**
 * O tamanho máximo do pedido que leva os documentos já lidos. Fica abaixo do que um site publicado aceita num pedido
 * (4,5 MB na Vercel); a tela monta o pedido para caber aqui e a rota recusa o que passar.
 */
export const EXTRACTED_REQUEST_BYTES = 4 * 1024 * 1024;
