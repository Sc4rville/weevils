FROM weevils-test-copy:1 AS fixture
FROM ubuntu:24.04
COPY --from=fixture /usr/local/bin/node /opt/fixture-node
RUN apt-get update -qq && apt-get install -y --no-install-recommends curl ca-certificates sudo >/dev/null && echo 'ubuntu ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/ubuntu && chmod 440 /etc/sudoers.d/ubuntu
