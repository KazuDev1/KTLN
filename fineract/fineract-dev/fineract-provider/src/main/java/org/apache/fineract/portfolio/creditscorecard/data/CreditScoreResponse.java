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
package org.apache.fineract.portfolio.creditscorecard.data;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.math.BigDecimal;
import lombok.Data;

/**
 * Response DTO for Credit Scorecard ML prediction API
 * Maps the JSON response from the external Python/Django service
 */
@Data
@JsonIgnoreProperties(ignoreUnknown = true)
public class CreditScoreResponse {

    /**
     * Probability/confidence score (0.0 to 1.0)
     */
    private BigDecimal probability;

    /**
     * Predicted label/classification (e.g., "good", "bad")
     */
    private String label;

    /**
     * ML method/algorithm used for prediction
     */
    private String method;

    /**
     * Color indicator (e.g., "green", "red")
     */
    private String color;

    /**
     * Wilks' Lambda statistic (multivariate analysis)
     */
    @JsonProperty("wilkis_lambda")
    private BigDecimal wilkisLambda;

    /**
     * Pillai's Trace statistic (multivariate analysis)
     */
    @JsonProperty("pillais_trace")
    private BigDecimal pillaisTrace;

    /**
     * Hotelling-Lawley Trace statistic (multivariate analysis)
     */
    @JsonProperty("hotelling_tawley")
    private BigDecimal hotellingTawley;

    /**
     * Roy's Greatest Root statistic (multivariate analysis)
     */
    @JsonProperty("roys_reatest_roots")
    private BigDecimal roysGreatestRoots;

    /**
     * ID of the prediction request in external service
     */
    @JsonProperty("request_id")
    private Integer requestId;

    /**
     * Checks if the prediction indicates good credit risk
     *
     * @return true if label is "good", false otherwise
     */
    public boolean isGoodRisk() {
        return "good".equalsIgnoreCase(label);
    }

    /**
     * Checks if the prediction indicates bad credit risk
     *
     * @return true if label is "bad", false otherwise
     */
    public boolean isBadRisk() {
        return "bad".equalsIgnoreCase(label);
    }
}
