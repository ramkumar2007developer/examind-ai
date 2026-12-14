import re
from typing import Dict, List, Optional, Set
import chromadb
from langchain_text_splitters import RecursiveCharacterTextSplitter
from sentence_transformers import SentenceTransformer
from app.core.config import settings
from app.services.text_cleaner import (
    detect_document_language,
    has_tamil_content,
    sanitize_extracted_text,
)

EMBEDDING_MODEL_NAME = "all-MiniLM-L6-v2"
MULTILINGUAL_EMBEDDING_MODEL_NAME = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
COLLECTION_NAME = "examind_documents"
MULTILINGUAL_COLLECTION_NAME = "examind_documents_multilingual_v1"
UPSERT_BATCH_SIZE = 500

_embedding_model: Optional[SentenceTransformer] = None
_multilingual_model: Optional[SentenceTransformer] = None
_chroma_client: Optional[chromadb.PersistentClient] = None
_SOURCE_MARKER_RE = re.compile(r"\[(Page|Slide)\s+(\d+)\]", re.IGNORECASE)
_KEYWORD_TOKEN_RE = re.compile(r"[a-zA-Z0-9]{3,}|[\u0B80-\u0BFF]{2,}")


def get_embedding_model() -> SentenceTransformer:
    """Lazy-load the default English SentenceTransformer model once and reuse it."""
    global _embedding_model
    if _embedding_model is None:
        _embedding_model = SentenceTransformer(EMBEDDING_MODEL_NAME)
    return _embedding_model


def get_multilingual_embedding_model() -> SentenceTransformer:
    """Lazy-load the multilingual (Tamil + English) SentenceTransformer model once."""
    global _multilingual_model
    if _multilingual_model is None:
        _multilingual_model = SentenceTransformer(MULTILINGUAL_EMBEDDING_MODEL_NAME)
    return _multilingual_model


def _get_chroma_client() -> chromadb.PersistentClient:
    global _chroma_client
    if _chroma_client is None:
        _chroma_client = chromadb.PersistentClient(path=str(settings.CHROMA_DIR))
    return _chroma_client


def get_collection(multilingual: bool = False):
    """Return the persistent ChromaDB collection for English or multilingual document chunks."""
    client = _get_chroma_client()
    name = MULTILINGUAL_COLLECTION_NAME if multilingual else COLLECTION_NAME
    return client.get_or_create_collection(name=name)


def _extract_search_keywords(text: str) -> Set[str]:
    """Extract English and Tamil keywords (including stems for inflected Tamil words)."""
    tokens: Set[str] = set()
    for raw in _KEYWORD_TOKEN_RE.findall(text or ""):
        tok = raw.lower()
        tokens.add(tok)
        if len(tok) >= 6 and "\u0B80" <= tok[0] <= "\u0BFF":
            tokens.add(tok[:5])
    return tokens


def extract_source_ref(text: str) -> str:
    """Extract page/slide reference from chunk markers if present."""
    matches = _SOURCE_MARKER_RE.findall(text or "")
    if not matches:
        return ""
    first_kind, first_num = matches[0]
    last_kind, last_num = matches[-1]
    if first_num == last_num:
        return f"{first_kind.title()} {first_num}"
    return f"{first_kind.title()}s {first_num}-{last_num}"


def chunk_text(full_text: str, chunk_size: int = 800, chunk_overlap: int = 150) -> List[str]:
    """Split extracted document text into overlapping chunks for RAG."""
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
        separators=["\n\n", "\n", ". ", " ", ""],
    )
    chunks = [c.strip() for c in splitter.split_text(full_text) if c.strip()]
    return chunks


def index_document(
    document_id: str,
    full_text: str,
    filename: str = "",
    file_type: str = "pdf",
) -> int:
    """
    Sanitize and chunk text, compute embeddings (multilingual model for Tamil/mixed
    documents into a versioned collection; existing model for English), and upsert in batches.
    """
    clean_text = sanitize_extracted_text(full_text, stage="rag_indexing")
    chunks = [
        sanitize_extracted_text(c, stage="rag_chunk", normalize=False)
        for c in chunk_text(clean_text)
    ]
    chunks = [c for c in chunks if c]
    if not chunks:
        return 0

    use_multilingual = has_tamil_content(clean_text, min_chars=5)
    doc_lang = detect_document_language(clean_text)
    model = get_multilingual_embedding_model() if use_multilingual else get_embedding_model()
    model_name = MULTILINGUAL_EMBEDDING_MODEL_NAME if use_multilingual else EMBEDDING_MODEL_NAME
    embeddings = model.encode(chunks, batch_size=64, show_progress_bar=False).tolist()

    collection = get_collection(multilingual=use_multilingual)
    clean_filename = sanitize_extracted_text(filename, stage="rag_metadata")

    for start in range(0, len(chunks), UPSERT_BATCH_SIZE):
        end = start + UPSERT_BATCH_SIZE
        batch_chunks = chunks[start:end]
        batch_embeddings = embeddings[start:end]
        batch_ids = [f"{document_id}_chunk_{idx}" for idx in range(start, start + len(batch_chunks))]
        batch_metas = [
            {
                "document_id": document_id,
                "chunk_index": idx,
                "filename": clean_filename,
                "file_type": file_type,
                "source_ref": extract_source_ref(chunk),
                "language": doc_lang,
                "embedding_model": model_name,
            }
            for idx, chunk in zip(range(start, start + len(batch_chunks)), batch_chunks)
        ]
        collection.upsert(
            ids=batch_ids,
            documents=batch_chunks,
            embeddings=batch_embeddings,
            metadatas=batch_metas,
        )

    return len(chunks)


def _select_collection_and_model(document_id: str):
    """Select the multilingual collection when the document is indexed there, else default."""
    multi_col = get_collection(multilingual=True)
    try:
        probe = multi_col.get(where={"document_id": document_id}, limit=1, include=[])
        if probe and probe.get("ids"):
            return multi_col, get_multilingual_embedding_model()
    except Exception:
        pass
    return get_collection(multilingual=False), get_embedding_model()


def retrieve_relevant_chunks_with_sources(
    document_id: str,
    query: str,
    topic: str = "",
    top_k: int = 4,
) -> List[Dict[str, str]]:
    """
    Run semantic search filtered by document_id, re-rank with multilingual topic/query
    keyword overlap, and return chunks with page/slide/chunk source references.
    """
    search_text = sanitize_extracted_text(
        f"{topic}: {query}".strip(": ").strip(),
        stage="rag_query",
    )
    collection, model = _select_collection_and_model(document_id)
    query_embedding = model.encode([search_text], show_progress_bar=False).tolist()

    candidate_k = max(top_k * 3, 10)
    results = collection.query(
        query_embeddings=query_embedding,
        n_results=candidate_k,
        where={"document_id": document_id},
        include=["documents", "metadatas", "distances"],
    )

    docs = (results.get("documents") or [[]])[0]
    metas = (results.get("metadatas") or [[]])[0]
    dists = (results.get("distances") or [[]])[0]

    if not docs:
        return []

    keywords = _extract_search_keywords(f"{topic} {query}")

    scored = []
    for idx, doc_text in enumerate(docs):
        meta = metas[idx] if idx < len(metas) and isinstance(metas[idx], dict) else {}
        dist = dists[idx] if idx < len(dists) and dists[idx] is not None else 1.0
        lower_text = doc_text.lower()
        keyword_hits = sum(1 for kw in keywords if kw in lower_text)
        # Lower score is better: semantic distance minus small keyword bonus
        rank_score = float(dist) - (0.04 * keyword_hits)

        ref = meta.get("source_ref") or extract_source_ref(doc_text)
        chunk_num = meta.get("chunk_index")
        chunk_label = f"Chunk {chunk_num + 1}" if isinstance(chunk_num, int) else f"Match {idx + 1}"
        source_label = f"{ref} ({chunk_label})" if ref else chunk_label

        scored.append(
            (
                rank_score,
                {
                    "text": doc_text,
                    "source": source_label,
                },
            )
        )

    scored.sort(key=lambda item: item[0])
    return [item[1] for item in scored[:top_k]]


def retrieve_relevant_chunks(document_id: str, query: str, top_k: int = 4) -> List[str]:
    """Run similarity search in ChromaDB for the given document and query."""
    hits = retrieve_relevant_chunks_with_sources(document_id, query, top_k=top_k)
    return [h["text"] for h in hits]


def delete_document_vectors(document_id: str) -> None:
    """Remove all ChromaDB vectors belonging to the specified document_id across collections."""
    for is_multi in (False, True):
        try:
            collection = get_collection(multilingual=is_multi)
            collection.delete(where={"document_id": document_id})
        except Exception:
            pass
