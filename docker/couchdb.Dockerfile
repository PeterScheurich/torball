# Copied in, not mounted: the start script of the CouchDB image changes the owner of every file below
# /opt/couchdb and gives up when it may not, as with a read-only mount.
FROM couchdb:3.5
COPY docker/couchdb-local.ini /opt/couchdb/etc/local.d/90-torball.ini
