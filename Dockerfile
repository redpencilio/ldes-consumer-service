FROM semtech/mu-javascript-template:feature-draft-1.10.0-clean-slim

LABEL maintainer="info@redpencil.io"

ENV PERSIST_STATE="false"
ENV LDES_ENDPOINT_VIEW="http://ldes-time-fragmenter:3000/example/1"
ENV REPLACE_VERSIONS="true"
ENV DEBUG_AUTH_HEADERS="false"
ENV LOG_SPARQL_ALL="false"
