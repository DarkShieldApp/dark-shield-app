# Gobernanza y sostenibilidad — Dark-Shield

| Campo       | Valor                                                                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Práctica    | P9 — Preparación del proyecto para Open Source                                                                                  |
| Equipo      | D — Gobernanza y sostenibilidad                                                                                                 |
| Integrantes | Ignacio Jose Garcia Garcia (secciones 1–3) · Mario Merino Zapata (secciones 4–6)                                                |
| Fecha       | 24/11/2026                                                                                                                      |
| Estado      | Secciones 1–3: **listas para la puesta en común** · Secciones 4–6: **borrador pendiente de revisión de Mario**                  |
| Base        | `main` al cierre del Sprint 1 (`439681e`), acuerdo de trabajo de P6 e informe de cierre `docs/qa/informe-seguimiento-sprint.md` |

Las reglas y asignaciones siguientes son la propuesta del Equipo D para la apertura formal. En el Sprint 1 se trabajó mediante PR sobre `main` protegida. Las aprobaciones registradas y el alcance de la evidencia histórica se detallan en el [informe de cierre](../qa/informe-seguimiento-sprint.md).

## 1. Modelo de gobernanza

**Decisión: modelo híbrido formado por _maintainers_ por área y un Comité de Dirección (_Steering Committee_) de 3 personas.**

| Órgano                  | Qué decide                                                                                                                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Maintainers de área** | Decisiones técnicas del día a día de su área: revisión y fusión de PR, diseño interno y deuda técnica.                                                                                     |
| **Comité de Dirección** | Roadmap y releases, alta y baja de maintainers, decisiones que afectan a varias áreas, política de moderación y privacidad, cambios en esta gobernanza, y última instancia en desacuerdos. |

**Composición inicial del Comité** (número impar para que no haya empates):

1. **Iván Pedraza Díez**, por su papel de PO: visión de producto y Product Backlog.
2. **Sergio Fernández López**, por su papel de SM: facilitación y proceso.
3. **Un maintainer del área de base de datos y seguridad**, elegido por los maintainers. Proponemos a **Jorge García Galeote**, responsable de HU-14 (roles y permisos).

El mandato dura hasta la release 1.0 o 6 meses, lo que ocurra antes; después, los maintainers votan la renovación. **Cuando haya al menos 2 maintainers externos activos, el Comité pasará a 5 miembros con al menos un puesto externo.** Así se evita que el proyecto sea un «club cerrado» del grupo de clase.

**Transparencia:** para la apertura se publicaría la gobernanza en `GOVERNANCE.md` y la lista de maintainers en `MAINTAINERS.md`. Las decisiones se registran en GitHub: en issues con la etiqueta `decision` o, si son de arquitectura, como ADR en `docs/adr/`. Discord y ClickUp pueden seguir usándose para la coordinación interna, pero **ninguna decisión vinculante se toma solo allí**. Es la regla de P6 («las decisiones quedan registradas en ClickUp») trasladada a un espacio público.

**Justificación frente a las alternativas:**

| Modelo                           | Valoración para Dark-Shield                                                                                                                                                                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| BDFL                             | No hay un fundador único: las 8 HU del Sprint 1 tuvieron responsables distintos. Concentraría el _bus factor_ en la persona que decide y contradice la propiedad colectiva acordada en P6.                                                 |
| Comité puro (los 8 deciden todo) | Sería lento: con 8 estudiantes a tiempo parcial, cada decisión necesitaría quórum. Además deja fuera a los contribuidores externos.                                                                                                        |
| Do-ocracia sin estructura        | Es arriesgada en un proyecto que publica acusaciones sobre webs y trata datos personales: alguien tiene que poder decir «no» y responder de ello.                                                                                          |
| **Híbrido (elegido)**            | Las decisiones técnicas las toma quien conoce el área, así que son rápidas. Las de producto, seguridad y privacidad las toma un órgano pequeño y estable. Reutiliza lo que ya funciona: los roles PO y SM, y la matriz de revisores de P4. |

---

## 2. Quién revisa y acepta cambios

### Roles

| Rol                      | Puede                                                             | Cómo se llega                                                                                                                                |
| ------------------------ | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Contribuidor             | Abrir issues y PR, comentar y revisar sin voto vinculante         | Cualquier persona que acepte el Code of Conduct                                                                                              |
| Maintainer de área       | Aprobar y fusionar PR de su área y etiquetar issues               | Al menos 5 PR fusionadas en el área durante 2 meses, propuesta de un maintainer y consenso perezoso de 7 días entre los maintainers del área |
| Comité de Dirección      | Lo indicado en la sección 1                                       | Sección 1                                                                                                                                    |
| Owner de la organización | Gestionar la configuración de GitHub y de Supabase y los secretos | Al menos 2 personas del Comité (véase la sección 5, R2)                                                                                      |

### Áreas y maintainers iniciales (`.github/CODEOWNERS`)

La asignación propuesta parte de la responsabilidad de cada persona en P4 y de la autoría real en el Sprint 1. El objetivo es cubrir cada área con al menos dos maintainers.

| Área                      | Rutas                                                                       | Maintainers iniciales                                              | Aprobaciones necesarias                              |
| ------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------- |
| Base de datos y seguridad | `supabase/`                                                                 | Jorge García Galeote, Ignacio José García García                   | **2**, al menos una de un maintainer del área        |
| Backend y API             | `web/src/server/`, `web/src/app/api/`                                       | Mario Polaino Blanco, Ildefonso A. Ruiz Beltrán, Iván Pedraza Díez | 1; **2** si toca autorización, sesión o credibilidad |
| Interfaz web              | `web/src/app/` (salvo `api/`), `web/src/lib/`                               | Sergio Fernández López, Gregorio Merchán Merchán                   | 1                                                    |
| Extensión                 | `extension/`                                                                | **Sin asignar: hacen falta 2 voluntarios antes de publicar**       | 1                                                    |
| CI, dependencias e infra  | `.github/`, `package.json`, `package-lock.json`, `sonar-project.properties` | Mario Merino Zapata y un miembro del Comité                        | **2**                                                |
| Documentación             | `docs/`, `*.md`                                                             | Cualquier maintainer                                               | 1                                                    |

### Reglas de aceptación

1. **Nadie fusiona su propia PR.** La fusiona el último maintainer que la aprueba. Permitirá identificar en GitHub a la persona que acepta el cambio.
2. **`main` protegida por configuración, no solo por acuerdo:** PR obligatoria, CI obligatorio (jobs `check` y `database`), aprobación de CODEOWNERS, _squash merge_ y sin _push_ forzado. El Equipo B verificaría su configuración antes del anuncio.
3. **Se exigen 2 aprobaciones** en los cambios con impacto de seguridad o privacidad: migraciones, RLS y permisos; autorización y sesión; el algoritmo de credibilidad; dependencias nuevas; _workflows_ de CI; y el tratamiento de evidencias o datos personales.
4. **Las funcionalidades nuevas necesitan una issue aceptada antes de la PR.** Una nueva HU o un cambio en las reglas de credibilidad o de moderación requiere una issue con la etiqueta `accepted`, que pone el PO o el Comité. Así un contribuidor externo no invierte trabajo en algo que luego se rechazará. Los bugs y la documentación no lo necesitan.
5. **Criterio de aceptación:** la DoD de P6 adaptada a un proyecto abierto. CI en verde, cobertura de al menos el 80 % por archivo, pruebas del cambio, documentación actualizada en la misma PR, ningún secreto ni dato personal real, y la plantilla de PR completa. La validación de los criterios de aceptación por el PO solo se mantiene para las funcionalidades.
6. **Las PR externas** necesitan la aprobación de un maintainer para ejecutar los _workflows_ la primera vez que contribuye una persona (ajuste de GitHub para contribuidores nuevos), porque el CI levanta Supabase con Docker. Primera respuesta en un máximo de **5 días hábiles**, con un maintainer de _triage_ que rota cada semana.
7. **Releases:** las decide el Comité y se publican con _tag_ y _changelog_, en línea con la práctica XP de _Small Releases_ de P6.

---

## 3. Resolución de desacuerdos

Los desacuerdos se resuelven de forma **asíncrona y pública**, con argumentos técnicos, y la decisión queda documentada. Se sigue la escalera de P6 (alternativas, prototipo y facilitación), adaptada a personas que no coinciden en una reunión diaria.

| Nivel           | Quién                | Cómo                                                                                                                                                                                                           | Plazo máximo    |
| --------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| 1. Conversación | Autor y revisor      | En la propia PR o issue, cada parte expone su alternativa, sus ventajas, sus inconvenientes y sus riesgos. Si hace falta, se hace un prototipo o _spike_.                                                      | 5 días hábiles  |
| 2. Área         | Maintainers del área | **Consenso perezoso:** una propuesta escrita se adopta si nadie la objeta con argumentos en 72 h.                                                                                                              | 72 h            |
| 3. Comité       | Comité de Dirección  | Se pone la etiqueta `needs-decision` y cada parte resume su postura en un comentario. Se vota por mayoría simple. Un miembro implicado en el desacuerdo se abstiene y le sustituye un maintainer no implicado. | 10 días hábiles |

**Reglas complementarias:**

- **Bloqueo de seguridad:** un maintainer de base de datos y seguridad puede bloquear una PR con una objeción justificada de seguridad o privacidad. Solo el Comité puede levantar el bloqueo, y debe documentar el riesgo que acepta. El Sprint 1 ya dejó tres fallos de RLS o permisos que las pruebas no detectaron (OBS-01, OBS-05 y OBS-06).
- **Producto frente a técnica:** si el desacuerdo afecta al alcance, a los requisitos o al valor del producto, el PO hace la propuesta y el Comité decide. En P6, el PO ya intervenía en estas decisiones.
- **Si no hay decisión en plazo, se mantiene el estado actual** y no se fusiona nada. Ante la duda en un proyecto sensible, no se cambia nada.
- **Registro:** toda decisión de nivel 3 se cierra con un comentario con la etiqueta `decision` o con un ADR. Solo se reabre si aparece información nueva (datos, una incidencia o un cambio de contexto).
- **Conflictos personales o de conducta:** no siguen esta escalera. Se gestionan con el Code of Conduct (Equipo C) y los atiende el Comité sin los miembros implicados.

En el cierre del Sprint 1, OBS-02 documentó un mínimo de confianza sin aprobar. El Equipo D utilizó ese caso para ilustrar el nivel 3: el PO presentaría una alternativa y el Comité documentaría la decisión. La [regla actual de valoración](../domain-design.md#identidad-y-permisos) fija el mínimo inicial en 15. El tratamiento de parámetros en una publicación futura pertenece a la [estrategia de apertura](open-source-strategy.md).

---

## 4. Relevo en áreas críticas

El análisis del 24/11/2026 partía de las [mediciones del Sprint 1](../qa/informe-seguimiento-sprint.md). Estas eran las dependencias de personas y accesos que identificó el Equipo D.

| Área                                   | Qué pasaría                                                                                                   | Medios disponibles al cierre                                          | Necesidad identificada                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Base de datos y seguridad              | Nadie se atreve a tocar las migraciones ni las RLS, y los cambios se paran o se hacen sin entenderlos.        | 22 suites pgTAP con 1015 aserciones y 'docs/domain-design.md'.        | Una segunda persona que domine las políticas RLS y el modelo de permisos.                               |
| Credibilidad y valoraciones (HU-08/09) | La regla central del producto queda sin dueño y aparecen cambios que alteran resultados sin que se note.      | 921 tests de Vitest con un 99 % de cobertura de líneas y 'docs/api/'. | Documentación interna, no pública, que explique por qué la fórmula es la que es, no solo cómo funciona. |
| Extensión                              | El área se queda sin nadie. Hoy el impacto es bajo porque solo existe el popup, pero será alto cuando crezca. | Su tamaño mínimo.                                                     | Dos maintainers (sección 2).                                                                            |
| Administración de cuentas              | Nadie puede cambiar ajustes de la organización 'DarkShieldApp' ni gestionar el proyecto Supabase.             | Nada documentado.                                                     | Saber quiénes son hoy los owners y que haya al menos dos.                                               |

En la simulación de P6, el equipo pudo reasignar en pocos días el trabajo de Mario Polaino. Esa experiencia respaldaba la rotación. La falta de un segundo administrador o el abandono de todo el equipo al terminar la asignatura requieren acuerdos de continuidad específicos.

## 5. Riesgos de continuidad

| #   | Riesgo                                                                                              | Prob. / Impacto | Señal de alerta                                                                                   | Mitigación                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Responsable propuesto |
| --- | --------------------------------------------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| R1  | Abandono colectivo al terminar la asignatura                                                        | Alta / Alta     | 30 días sin commits en 'main'                                                                     | Antes de publicar, al menos 2 maintainers se comprometen por escrito a seguir, con un tiempo semanal acotado. El README indica el estado del proyecto (activo o en mantenimiento). Tras 6 meses sin maintainers se abre una issue pública buscando relevo y, si nadie lo asume, se archiva el repositorio indicándolo. Se ofrece como tema de TFG o para futuras ediciones de la asignatura.                                                                                                                                                                                                                                                 | Comité                |
| R2  | Concentración de conocimiento y de accesos (bus factor)                                             | Media / Alta    | Un área con un solo revisor activo, o más del 50 % de los commits del trimestre en 1 o 2 personas | Al menos 2 owners en la organización de GitHub y en Supabase, con 2FA obligatorio. Credenciales en un gestor compartido y nunca en Discord. Mínimo 2 maintainers por área y revisores rotatorios. ADR para cada decisión no obvia.                                                                                                                                                                                                                                                                                                                                                                                                           | Comité y Equipo B     |
| R3  | Coste y carga de operar una instancia pública (infraestructura, moderación y reclamaciones legales) | Media / Alta    | Más del 80 % del almacenamiento gratuito usado, o reportes sin moderar durante más de 7 días      | En la estimación de P9, el plan gratuito de Supabase pausaba los proyectos tras 1 semana sin actividad e incluía 1 GB de almacenamiento de archivos, que las evidencias en imagen agotarán. El equipo tomó 25 $/mes como referencia para el plan Pro. Antes de contratar se revisarán las condiciones vigentes. Medidas: separar el código abierto de la instancia operada; documentar el _self-hosting_ con Supabase local; resolver los límites y la limpieza de subidas (OBS-18); definir una política de moderación y un canal de retirada antes de abrir una instancia pública (hoy la moderación se hace a mano desde Studio, OBS-08). | Comité                |

## 6. Modelo de sostenibilidad

_**Propuesta: modelo comunitario con financiación transparente (donaciones y patrocinios a través de Open Collective) y una vía académica e institucional. Se descarta el Open Core.**_

| Opción                       | Valoración                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open Core                    | No se adopta: no se venden módulos cerrados ni funcionalidades de pago. Las dos piezas que no se publican, el algoritmo de puntuación de reportes y el código de seguridad de los datos de los clientes, quedan fuera para evitar su mal uso por usuarios maliciosos, no por motivos comerciales; el comportamiento de la puntuación se documenta en público (`open-source-strategy.md`, sección 2). |
| Servicios o consultoría      | Por ahora no: falta capacidad. Además, cobrar a empresas por auditar sus webs crea un **conflicto de interés** con la publicación de reportes sobre esas mismas webs.                                                                                                                                                                                                                                |
| Patrocinio corporativo       | Solo con una política pública de conflicto de interés: el patrocinador no influye en los reportes ni en la moderación, y si es reportado, lo gestionan moderadores sin relación con él.                                                                                                                                                                                                              |
| Donaciones (Open Collective) | Los gastos son públicos, algo coherente con un proyecto de transparencia. Cubren lo imprescindible: el plan Pro de Supabase (≈300 $/año) y el dominio.                                                                                                                                                                                                                                               |
| Académica e institucional    | La UMA puede aportar TFG, prácticas y futuras ediciones de la asignatura, que son una fuente estable de contribuidores. Las asociaciones de consumidores pueden colaborar en la moderación y el contenido. También hay convocatorias de financiación de software libre o de interés público.                                                                                                         |

La propuesta distingue tres etapas: distribuir primero el código y una demo con recursos gratuitos, buscar financiación de la instancia mediante Open Collective cuando existan usuarios reales y, a medio plazo, concurrir a convocatorias institucionales. Cada etapa necesita responsables de mantenimiento.

---

## Condiciones propuestas para la apertura

| Acción                                                                                                             | Momento             | Responsable | Coordina con |
| ------------------------------------------------------------------------------------------------------------------ | ------------------- | ----------- | ------------ |
| Publicar `GOVERNANCE.md` y `MAINTAINERS.md` a partir de las secciones 1 y 2                                        | Antes de publicar   | Equipo D    | —            |
| Crear `.github/CODEOWNERS` con las áreas de la sección 2                                                           | Antes de publicar   | Equipo D    | Equipo B     |
| Verificar en `main` las reglas de apertura (CI obligatorio, aprobación de CODEOWNERS, _squash_, sin fusión propia) | Antes de publicar   | Equipo B    | Equipo D     |
| Crear las etiquetas `accepted`, `needs-decision`, `decision` y `security-block`                                    | Antes de publicar   | Equipo C    | Equipo D     |
| Asignar 2 maintainers a `extension/`                                                                               | Antes de publicar   | Comité      | —            |
| Llevar a issues públicas o ADR las decisiones abiertas que hoy están en ClickUp o Discord                          | Primera publicación | PO          | —            |
| Comprobar quiénes son los owners de GitHub y Supabase y que haya al menos dos (propuesta)                          | Antes de publicar   | Comité      | Equipo B     |
| Recoger el compromiso escrito de los maintainers que seguirán tras la asignatura (propuesta)                       | Antes de publicar   | Comité      | Equipo A     |
| Abrir Open Collective cuando exista una instancia pública (propuesta)                                              | Después de publicar | Comité      | —            |
