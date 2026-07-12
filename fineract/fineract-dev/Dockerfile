# Licensed to the Apache Software Foundation (ASF) under one
# or more contributor license agreements. See the NOTICE file
# distributed with this work for additional information
# regarding copyright ownership. The ASF licenses this file
# to you under the Apache License, Version 2.0 (the
# "License"); you may not use this file except in compliance
# with the License. You may obtain a copy of the License at
#
# http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing,
# software distributed under the License is distributed on an
# "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
# KIND, either express or implied. See the License for the
# specific language governing permissions and limitations
# under the License.
#

FROM eclipse-temurin:21-jdk-jammy

# Set working directory
WORKDIR /app

# Install necessary packages
RUN apt-get update && apt-get install -y \
    curl \
    wget \
    unzip \
    && rm -rf /var/lib/apt/lists/*

# Copy gradle wrapper and build files
COPY gradlew .
COPY gradle gradle
COPY build.gradle .
COPY settings.gradle .
COPY gradle.properties .

# Copy all source code
COPY . .

# Make gradlew executable
RUN chmod +x gradlew

# Build the application with memory optimization
RUN ./gradlew -x test :fineract-provider:bootJar --no-daemon --max-workers=1 -Dorg.gradle.jvmargs="-Xmx3g -XX:+UseParallelGC -XX:MaxMetaspaceSize=512m" --gradle-user-home=/tmp/gradle

# Expose ports
EXPOSE 8080 8443

# Set default command with scorecard plugin on the classpath
CMD ["java", "-Dloader.path=/app/custom/plugins/scorecard/lib", "-jar", "/app/fineract-provider/build/libs/fineract-provider-0.1.0-SNAPSHOT.jar"]
