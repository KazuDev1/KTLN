/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership. The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License. You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
package org.apache.fineract.portfolio.creditscorecard.config;

import java.util.ArrayList;
import java.util.List;
import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.web.client.RestTemplate;

/**
 * Configuration class for Credit Scorecard external service integration.
 * Provides HTTP client settings and RestTemplate bean for API communication.
 */
@Configuration
@ConfigurationProperties(prefix = "fineract.credit-scorecard")
@Data
public class CreditScorecardClientConfig {

    /**
     * Base URL of the external Credit Scorecard service
     * Default: http://localhost:8000
     */
    private String baseUrl = "http://localhost:8000";

    /**
     * API version to use
     * Default: v1
     */
    private String apiVersion = "v1";

    /**
     * Connection timeout in milliseconds
     * Default: 5000ms (5 seconds)
     */
    private Integer connectTimeout = 5000;

    /**
     * Read timeout in milliseconds
     * Default: 10000ms (10 seconds)
     */
    private Integer readTimeout = 10000;

    /**
     * Default classifier/algorithm to use
     * Default: VietnamRandomForestClassifier (Vietnam Credit Scoring Model)
     * Legacy: RandomForestClassifier (German Credit Dataset)
     */
    private String defaultClassifier = "VietnamRandomForestClassifier";

    /**
     * Default dataset name
     * Default: vietnam (Vietnam Credit Scoring Model)
     * Legacy: german (German Credit Dataset)
     */
    private String defaultDataset = "vietnam";

    /**
     * Default model version
     * Default: 1.0.0 (Vietnam Credit Scoring Model)
     * Legacy: 0.0.1 (German Credit Dataset)
     */
    private String defaultModelVersion = "1.0.0";

    /**
     * Creates and configures RestTemplate bean for Credit Scorecard API calls
     * with proper JSON message converters to ensure Map serialization works correctly.
     *
     * @return Configured RestTemplate instance
     */
    @Bean
    public RestTemplate creditScorecardRestTemplate() {
        RestTemplate restTemplate = new RestTemplate();
        
        // Get existing message converters
        List<HttpMessageConverter<?>> messageConverters = new ArrayList<>(restTemplate.getMessageConverters());
        
        // Ensure Jackson converter is present and properly configured
        MappingJackson2HttpMessageConverter jacksonConverter = new MappingJackson2HttpMessageConverter();
        List<MediaType> supportedMediaTypes = new ArrayList<>(jacksonConverter.getSupportedMediaTypes());
        supportedMediaTypes.add(MediaType.APPLICATION_JSON);
        supportedMediaTypes.add(MediaType.APPLICATION_OCTET_STREAM);
        jacksonConverter.setSupportedMediaTypes(supportedMediaTypes);
        
        // Add Jackson converter if not already present, or replace existing one
        boolean hasJackson = false;
        for (int i = 0; i < messageConverters.size(); i++) {
            if (messageConverters.get(i) instanceof MappingJackson2HttpMessageConverter) {
                messageConverters.set(i, jacksonConverter);
                hasJackson = true;
                break;
            }
        }
        if (!hasJackson) {
            messageConverters.add(0, jacksonConverter); // Add at the beginning for priority
        }
        
        restTemplate.setMessageConverters(messageConverters);
        return restTemplate;
    }
}
