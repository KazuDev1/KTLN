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
package org.apache.fineract.portfolio.creditscorecard.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.fineract.portfolio.creditscorecard.config.CreditScorecardClientConfig;
import org.apache.fineract.portfolio.creditscorecard.data.CreditScoreRequest;
import org.apache.fineract.portfolio.creditscorecard.data.CreditScoreResponse;
import org.apache.fineract.portfolio.creditscorecard.exception.CreditScorecardServiceException;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.client.HttpServerErrorException;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * HTTP client service for communicating with external Credit Scorecard ML
 * service.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class CreditScorecardHttpClient {

    private final RestTemplate creditScorecardRestTemplate;
    private final CreditScorecardClientConfig config;
    private final ObjectMapper objectMapper;

    /**
     * Calls external ML service to predict credit score.
     *
     * @param request the credit score request containing features and query
     *                parameters
     * @return the prediction response
     * @throws CreditScorecardServiceException if the call fails or returns an
     *                                         unexpected status
     */
    public CreditScoreResponse predictCreditScore(CreditScoreRequest request) {
        URI uri = buildApiUri(request);
        HttpHeaders headers = createHeaders();
        
        // Log request details before conversion
        if (request.getFeatures() != null) {
            log.debug("Request features before conversion - age: {}, sex: {}, job: {}, housing: {}, creditAmount: {}, duration: {}, purpose: {}",
                    request.getFeatures().getAge(), request.getFeatures().getSex(), request.getFeatures().getJob(),
                    request.getFeatures().getHousing(), request.getFeatures().getCreditAmount(),
                    request.getFeatures().getDuration(), request.getFeatures().getPurpose());
        } else {
            log.warn("Request features is null!");
        }
        
        Map<String, Object> body = request.toFeatureMap();
        
        // Log the converted body
        log.debug("Converted feature map: {}", body);
        
        // Validate that request body is not empty
        if (body == null || body.isEmpty()) {
            String errorMsg = "Credit score prediction request cannot be empty. Required fields: age, sex, job, housing, credit_amount, duration, purpose";
            log.error("{} Request features: {}", errorMsg, request.getFeatures());
            throw new CreditScorecardServiceException(errorMsg);
        }
        
        // Serialize Map to JSON string to ensure proper JSON format
        String jsonBody;
        try {
            jsonBody = objectMapper.writeValueAsString(body);
            log.debug("Serialized JSON body: {}", jsonBody);
        } catch (Exception e) {
            log.error("Failed to serialize request body to JSON: {}", e.getMessage(), e);
            throw new CreditScorecardServiceException("Failed to serialize request body to JSON: " + e.getMessage(), e);
        }
        
        HttpEntity<String> entity = new HttpEntity<>(jsonBody, headers);
        try {
            log.info("Sending credit score prediction request to {} with JSON body: {}", uri, jsonBody);
            ResponseEntity<CreditScoreResponse> response = creditScorecardRestTemplate.exchange(
                    uri, HttpMethod.POST, entity, CreditScoreResponse.class);
            return handleResponse(response);
        } catch (HttpServerErrorException e) {
            String errorMessage = extractErrorMessage(e);
            log.error("Error calling Credit Scorecard service at {}: Status={}, Message={}, ResponseBody={}", 
                    uri, e.getStatusCode(), e.getMessage(), e.getResponseBodyAsString());
            throw new CreditScorecardServiceException(
                    String.format("Failed to call Credit Scorecard service: %s. %s", 
                            e.getStatusCode(), errorMessage), e);
        } catch (RestClientException e) {
            log.error("Error calling Credit Scorecard service at {}: {}", uri, e.getMessage(), e);
            throw new CreditScorecardServiceException(
                    "Failed to call Credit Scorecard service: " + e.getMessage(), e);
        }
    }

    /**
     * Builds the API URI with required query parameters.
     */
    private URI buildApiUri(CreditScoreRequest request) {
        return UriComponentsBuilder.fromUriString(config.getBaseUrl())
                .path("/api/{version}/algorithms/predict")
                .queryParam("classifier", request.getClassifier())
                .queryParam("dataset", request.getDataset())
                .queryParam("version", request.getModelVersion())
                .queryParam("status", "production")
                .buildAndExpand(config.getApiVersion())
                .toUri();
    }

    /**
     * Creates HTTP headers for the request. Currently only sets JSON
     * content type.
     */
    private HttpHeaders createHeaders() {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        return headers;
    }

    /**
     * Handles the response from the external service.
     */
    private CreditScoreResponse handleResponse(ResponseEntity<CreditScoreResponse> response) {
        if (response.getStatusCode() == HttpStatus.OK && response.getBody() != null) {
            log.info("Credit score prediction successful. Label: {}, Probability: {}, Request ID: {}",
                    response.getBody().getLabel(), response.getBody().getProbability(),
                    response.getBody().getRequestId());
            return response.getBody();
        }
        String msg = String.format("Unexpected response from Credit Scorecard service: %s, body: %s",
                response.getStatusCode(), response.getBody());
        log.error(msg);
        throw new CreditScorecardServiceException(msg);
    }

    /**
     * Extracts error message from HttpServerErrorException response body.
     * Tries to parse JSON error response, falls back to raw response body.
     */
    private String extractErrorMessage(HttpServerErrorException e) {
        String responseBody = e.getResponseBodyAsString();
        if (responseBody == null || responseBody.trim().isEmpty()) {
            return e.getMessage();
        }
        
        // Try to extract detail from JSON response like {"detail":"..."}
        try {
            if (responseBody.contains("\"detail\"")) {
                int detailStart = responseBody.indexOf("\"detail\"");
                int valueStart = responseBody.indexOf("\"", detailStart + 8) + 1;
                int valueEnd = responseBody.indexOf("\"", valueStart);
                if (valueEnd > valueStart) {
                    return responseBody.substring(valueStart, valueEnd);
                }
            }
        } catch (Exception ex) {
            log.debug("Failed to parse error response body: {}", ex.getMessage());
        }
        
        // Return first 500 characters of response body if it's not too long
        return responseBody.length() > 500 ? responseBody.substring(0, 500) + "..." : responseBody;
    }

    /**
     * Checks if the Credit Scorecard service is reachable.
     */
    public boolean isServiceAvailable() {
        try {
            URI healthUri = UriComponentsBuilder.fromUriString(config.getBaseUrl())
                    .path("/api/{version}/algorithms")
                    .buildAndExpand(config.getApiVersion())
                    .toUri();
            ResponseEntity<String> resp = creditScorecardRestTemplate.getForEntity(healthUri, String.class);
            return resp.getStatusCode() == HttpStatus.OK;
        } catch (Exception e) {
            log.warn("Credit Scorecard health check failed: {}", e.getMessage());
            return false;
        }
    }

    /**
     * Calls external statistical scoring service to predict credit risk.
     *
     * @param request the credit score request containing features
     * @param scoringModel the statistical model to use (linearRegression, polynomialRegression, manova)
     * @return the prediction response
     * @throws CreditScorecardServiceException if the call fails
     */
    public CreditScoreResponse predictStatScore(CreditScoreRequest request, String scoringModel) {
        URI uri = buildStatApiUri(scoringModel);
        HttpHeaders headers = createHeaders();
        
        Map<String, Object> body = request.toFeatureMap();
        log.debug("Stat scoring request body: {}", body);
        
        if (body == null || body.isEmpty()) {
            throw new CreditScorecardServiceException("Statistical score prediction request cannot be empty");
        }
        
        String jsonBody;
        try {
            jsonBody = objectMapper.writeValueAsString(body);
            log.debug("Serialized stat JSON body: {}", jsonBody);
        } catch (Exception e) {
            log.error("Failed to serialize stat request body to JSON: {}", e.getMessage(), e);
            throw new CreditScorecardServiceException("Failed to serialize stat request body: " + e.getMessage(), e);
        }
        
        HttpEntity<String> entity = new HttpEntity<>(jsonBody, headers);
        try {
            log.info("Sending statistical score prediction request to {} with model: {}", uri, scoringModel);
            ResponseEntity<CreditScoreResponse> response = creditScorecardRestTemplate.exchange(
                    uri, HttpMethod.POST, entity, CreditScoreResponse.class);
            return handleResponse(response);
        } catch (HttpServerErrorException e) {
            String errorMessage = extractErrorMessage(e);
            log.error("Error calling Statistical Scoring service at {}: Status={}, Message={}", 
                    uri, e.getStatusCode(), errorMessage);
            throw new CreditScorecardServiceException(
                    String.format("Failed to call Statistical Scoring service: %s. %s", 
                            e.getStatusCode(), errorMessage), e);
        } catch (RestClientException e) {
            log.error("Error calling Statistical Scoring service at {}: {}", uri, e.getMessage(), e);
            throw new CreditScorecardServiceException(
                    "Failed to call Statistical Scoring service: " + e.getMessage(), e);
        }
    }

    /**
     * Builds the API URI for statistical scoring.
     * Uses same endpoint as ML scoring but with additional model_type parameter.
     */
    private URI buildStatApiUri(String scoringModel) {
        return UriComponentsBuilder.fromUriString(config.getBaseUrl())
                .path("/api/{version}/algorithms/predict")
                .queryParam("classifier", "VietnamCreditScoringRandomForestClassifier")
                .queryParam("dataset", "vietnam_credit_scoring")
                .queryParam("version", "0.0.1")
                .queryParam("model_type", scoringModel)
                .queryParam("status", "production")
                .buildAndExpand(config.getApiVersion())
                .toUri();
    }
}
