# ---- Etapa 1: compilar con Maven ------------------------------------------
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app
# Maven Central limita las descargas (HTTP 429) cuando muchos builds bajan todo de cero,
# como en los runners de GitHub. Más reintentos, con espera creciente de hasta 60 s.
ENV MAVEN_ARGS="-Daether.transport.http.retryHandler.count=10 -Daether.transport.http.retryHandler.intervalMax=60000"
COPY pom.xml .
# Capa de dependencias cacheada: si solo cambia el código, no se vuelven a descargar.
RUN mvn -B -q dependency:go-offline || true
COPY src ./src
RUN mvn -B -q -DskipTests package

# ---- Etapa 2: imagen liviana solo con el JRE --------------------------------
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/target/demo.jar app.jar
EXPOSE 8080
# La API no necesita ser root dentro del contenedor.
USER 10001
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
