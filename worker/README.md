# OpenRouter dictionary pilot

This optional command runs outside Firebase Hosting. It needs no Firebase credentials and cannot publish words. It ranks forms in **parallel.jsonl** against the repository base. The admin importer checks current Firestore entries and hidden words again. Counts differ from verses.jsonl because the parallel corpus covers fewer verses. An existing live edit can therefore cost a model request but will be excluded on import.

## Prepare on Ubuntu

From the repository root, replace the corpus path below with the location on your VM. Use a dedicated [OpenRouter key](https://openrouter.ai/settings/keys) with a small credit limit. Keep it outside the website and chat. The two local paths below are ignored by Git. Do not put secrets in app or db.

```bash
cd worker
umask 077
mkdir -p data.local
cp /path/to/Tedim-Bible-Corpus/parallel.jsonl data.local/
touch openrouter.local
chmod 600 openrouter.local
export LOCAL_UID="$(id -u)" LOCAL_GID="$(id -g)"
docker compose run --rm pilot --limit 100
```

This previews the queue without contacting OpenRouter. Docker may download the Node image. With Node 24 installed, the equivalent offline preview from worker is
`node pilot.mjs --corpus data.local/parallel.jsonl --out data.local/drafts.jsonl`.

## Generate only when ready to spend credits

Each pending word sends its spelling and up to five Tedim, English and Myanmar verse examples to OpenRouter and its selected provider. Use authorized data only. One request per word, up to 600 output tokens each. The word limit is not a dollar cap. Default model is openai/gpt-4.1-mini. Set OPENROUTER_MODEL to change to another model with strict JSON schema support. Evaluate accuracy with a Tedim speaker before scaling up.

```bash
read -rsp 'OpenRouter key: ' key
printf '%s' "$key" > openrouter.local
unset key
docker compose run --rm pilot --run --limit 5
```

Inspect the first five before continuing. Increase the total target to 100 with
`docker compose run --rm pilot --run --limit 100`.
Keep the same corpus, base dictionary, model and output for resume. Use a fresh output for a new batch or model. Completed rows are appended after each validated response, including abstentions. Provider-reported token counts and cost are saved when available. A failed or interrupted request may still incur a charge. The command stops on error without automatic retry. Correct the issue and repeat to skip saved rows.

## Review

Copy only data.local/drafts.jsonl to your computer. Open the dictionary admin panel, expand Hugging Face Corpus Import and select that file. Compare parallel verses, then choose Enrich. Edit both meanings, select the appropriate part of speech and confirm review. Skip names or unsupported grammatical categories. An abstention needs manual definitions. Only Publish new word creates an entry. The draft file remains local and includes corpus excerpts. Skip state lasts for the tab only.

Run offline tests from the repository root with `node --test tests/corpus.mjs tests/openrouter.mjs`.

## Review existing entries with missing definitions

Use the existing corpus and Docker setup. Preview five entries for free with
`docker compose run --rm --pull never pilot --repair --limit 5`.
Adding `--run` sends context to OpenRouter and can spend credits. The repair queue uses the local base dictionary. It cannot see recent Firestore edits. The admin importer filters those out and checks again when you publish.

The output defaults to repair-0.jsonl in data.local. Increase the limit to 100 to resume. For subsequent groups of 100 use --offset 100, --offset 200 and so on with the same input files. Each offset has its own default output file. Transfer the JSONL to the admin importer. Review each suggestion against the original example before publishing. If a term is absent from the parallel corpus, the worker tries its dictionary example, with no Myanmar source text and an occurrence count of one for that example. Entries without usable context are skipped. Review these manually with the Needs review filter.
